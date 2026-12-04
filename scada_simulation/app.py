"""
API FastAPI + IHM web do SCADA simulado.

    uvicorn app:app --reload        ->  http://localhost:8000      (IHM)
                                        http://localhost:8000/docs (Swagger da API)
"""
import mimetypes
import time
from contextlib import asynccontextmanager
from typing import Literal, Optional

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import os

import db as db
from plant import EQUIPAMENTOS
from simulador import Simulador

mimetypes.add_type("text/javascript", ".js")   # evita MIME errado no Windows (módulos ES)
BASE = os.path.dirname(os.path.abspath(__file__))
sim: Simulador = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    global sim
    conn = db.connect()
    db.init_schema(conn)
    conn.close()
    sim = Simulador()
    sim.start()
    yield
    sim.parar()
    sim.join(timeout=3)


app = FastAPI(title="SCADA Simulado", version="1.3", lifespan=lifespan)
app.mount("/static", StaticFiles(directory=os.path.join(BASE, "static")), name="static")


# ----------------------------------------------------------------------
#  Modelos
# ----------------------------------------------------------------------
class ComandoIn(BaseModel):
    equipamento: str
    comando: Literal["LIGAR", "DESLIGAR", "ABRIR", "FECHAR", "RESETAR"]
    operador: str = Field("operador", max_length=60)
    motivo: Optional[str] = Field(None, max_length=300)


class OcorrenciaIn(BaseModel):
    operador: str = Field(..., min_length=1, max_length=60)
    turno: Optional[Literal["A", "B", "C"]] = None
    categoria: Literal["OPERACAO", "MANUTENCAO", "SEGURANCA", "QUALIDADE", "OUTRO"] = "OPERACAO"
    tag: Optional[str] = None
    descricao: str = Field(..., min_length=3, max_length=1000)


class OcorrenciaStatusIn(BaseModel):
    status: Literal["ABERTA", "EM_ANDAMENTO", "ENCERRADA"]


class OperadorIn(BaseModel):
    operador: str = Field("operador", max_length=60)


class FalhaIn(BaseModel):
    equipamento: str


# ----------------------------------------------------------------------
#  IHM
# ----------------------------------------------------------------------
@app.get("/", include_in_schema=False)
def index():
    return FileResponse(os.path.join(BASE, "static", "index.html"))


# ----------------------------------------------------------------------
#  Estado e histórico
# ----------------------------------------------------------------------
@app.get("/api/estado", tags=["Planta"])
def estado():
    equipamentos = db.sql("SELECT tag, tipo, descricao, estado, atualizado_em FROM equipamentos ORDER BY tag")
    sensores = db.sql("""SELECT tag, descricao, unidade, valor_atual, limite_ll, limite_l, limite_h, limite_hh,
                                estado_alarme, atualizado_em FROM sensores ORDER BY tag""")
    pend = db.sql("""SELECT severidade, count(*) AS n FROM log_eventos
                      WHERE NOT reconhecido AND severidade <> 'INFO' GROUP BY severidade""")
    nao_rec = {r["severidade"]: r["n"] for r in pend}
    return {
        "equipamentos": equipamentos,
        "sensores": sensores,
        "alarmes_nao_reconhecidos": {"AVISO": nao_rec.get("AVISO", 0), "CRITICO": nao_rec.get("CRITICO", 0)},
        "simulador_ativo": bool(sim and sim.is_alive()),
    }


@app.get("/api/historico/{tag}", tags=["Planta"])
def historico(tag: str, minutos: int = Query(15, ge=1, le=1440)):
    """Série histórica do sensor, reduzida a ~400 pontos (média por janela)."""
    janela = max(2, int(minutos * 60 / 400))
    return db.sql(
        """SELECT FROM_UNIXTIME(FLOOR(UNIX_TIMESTAMP(ts) / %s) * %s) AS ts, AVG(valor) AS valor
             FROM leituras_sensores
            WHERE tag = %s AND ts >= UTC_TIMESTAMP(3) - INTERVAL %s MINUTE
            GROUP BY 1 ORDER BY 1""",
        (janela, janela, tag.upper(), minutos),
    )


# ----------------------------------------------------------------------
#  Comandos
# ----------------------------------------------------------------------
@app.post("/api/comandos", tags=["Comandos"])
def enviar_comando(c: ComandoIn):
    """Enfileira o comando e aguarda (até 4 s) o simulador executar/rejeitar."""
    tag = c.equipamento.upper()
    if tag not in EQUIPAMENTOS:
        raise HTTPException(404, f"Equipamento {tag} inexistente")
    _, cid = db.run(
        """INSERT INTO fila_comandos (equipamento, comando, origem, motivo)
           VALUES (%s,%s,%s,%s)""",
        (tag, c.comando, f"operador:{c.operador}", c.motivo))
    for _ in range(40):
        time.sleep(0.1)
        r = db.sql("SELECT id, equipamento, comando, status, resultado FROM fila_comandos WHERE id=%s", (cid,), one=True)
        if r["status"] != "PENDENTE":
            return r
    return r


@app.get("/api/comandos", tags=["Comandos"])
def listar_comandos(limite: int = Query(30, ge=1, le=500)):
    return db.sql("SELECT * FROM fila_comandos ORDER BY id DESC LIMIT %s", (limite,))


# ----------------------------------------------------------------------
#  Log de eventos / alarmes
# ----------------------------------------------------------------------
@app.get("/api/eventos", tags=["Log"])
def listar_eventos(
    severidade: Optional[Literal["INFO", "AVISO", "CRITICO"]] = None,
    apenas_alarmes: bool = False,
    nao_reconhecidos: bool = False,
    horas: int = Query(24, ge=1, le=720),
    limite: int = Query(100, ge=1, le=1000),
):
    cond, params = ["ts >= UTC_TIMESTAMP(3) - INTERVAL %s HOUR"], [horas]
    if severidade:
        cond.append("severidade = %s"); params.append(severidade)
    if apenas_alarmes:
        cond.append("severidade <> 'INFO'")
    if nao_reconhecidos:
        cond.append("NOT reconhecido AND severidade <> 'INFO'")
    params.append(limite)
    rows = db.sql(f"SELECT * FROM log_eventos WHERE {' AND '.join(cond)} ORDER BY id DESC LIMIT %s", params)
    for r in rows:
        r["reconhecido"] = bool(r["reconhecido"])
    return rows


@app.post("/api/eventos/{evento_id}/reconhecer", tags=["Log"])
def reconhecer(evento_id: int, o: OperadorIn):
    n, _ = db.run(f"""UPDATE log_eventos SET reconhecido=1, reconhecido_por=%s, reconhecido_em={db.NOW}
                      WHERE id=%s""", (o.operador, evento_id))
    if not n:
        raise HTTPException(404, "Evento não encontrado")
    return {"id": evento_id}


@app.post("/api/eventos/reconhecer-todos", tags=["Log"])
def reconhecer_todos(o: OperadorIn):
    n, _ = db.run(f"""UPDATE log_eventos SET reconhecido=1, reconhecido_por=%s, reconhecido_em={db.NOW}
                      WHERE reconhecido=0 AND severidade <> 'INFO'""", (o.operador,))
    return {"reconhecidos": n}


# ----------------------------------------------------------------------
#  Ocorrências dos operadores
# ----------------------------------------------------------------------
@app.get("/api/ocorrencias", tags=["Ocorrências"])
def listar_ocorrencias(apenas_abertas: bool = False, limite: int = Query(100, ge=1, le=1000)):
    cond = "WHERE status <> 'ENCERRADA'" if apenas_abertas else ""
    return db.sql(f"SELECT * FROM ocorrencias {cond} ORDER BY id DESC LIMIT %s", (limite,))


@app.post("/api/ocorrencias", tags=["Ocorrências"], status_code=201)
def criar_ocorrencia(o: OcorrenciaIn):
    tag = (o.tag or "").upper() or None
    _, oid = db.run(
        """INSERT INTO ocorrencias (operador, turno, categoria, tag, descricao)
           VALUES (%s,%s,%s,%s,%s)""",
        (o.operador, o.turno, o.categoria, tag, o.descricao))
    return db.sql("SELECT * FROM ocorrencias WHERE id=%s", (oid,), one=True)


@app.patch("/api/ocorrencias/{oc_id}", tags=["Ocorrências"])
def atualizar_ocorrencia(oc_id: int, s: OcorrenciaStatusIn):
    n, _ = db.run(f"""UPDATE ocorrencias
                        SET status=%s, encerrada_em = CASE WHEN %s='ENCERRADA' THEN {db.NOW} ELSE NULL END
                      WHERE id=%s""", (s.status, s.status, oc_id))
    if not n:
        raise HTTPException(404, "Ocorrência não encontrada")
    return db.sql("SELECT * FROM ocorrencias WHERE id=%s", (oc_id,), one=True)


# ----------------------------------------------------------------------
#  Simulação (apoio a testes)
# ----------------------------------------------------------------------
@app.post("/api/simulacao/falha", tags=["Simulação"])
def injetar_falha(f: FalhaIn):
    """Força falha em uma bomba para exercitar alarmes e logs."""
    if not sim.plant.injetar_falha(f.equipamento.upper()):
        raise HTTPException(400, "Informe uma bomba válida (P-101 ou P-102)")
    return {"ok": True}
