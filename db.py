"""Acesso ao MySQL do SCADA (driver PyMySQL, puro Python)."""
import os
import threading
from datetime import datetime, timezone
from decimal import Decimal

import pymysql
from pymysql.constants import CLIENT

from plant import EQUIPAMENTOS, SENSORES

BASE = os.path.dirname(os.path.abspath(__file__))
SCHEMA = os.path.join(BASE, "schema.sql")
CFG = dict(
    host=os.getenv("SCADA_DB_HOST", "127.0.0.1"),
    port=int(os.getenv("SCADA_DB_PORT", "3306")),
    user=os.getenv("SCADA_DB_USER", "scada"),
    password=os.getenv("SCADA_DB_PASSWORD", "scada"),
    database=os.getenv("SCADA_DB_NAME", "scada"),
)
NOW = "UTC_TIMESTAMP(3)"


def connect(retries=1):
    """Abre conexão (autocommit, UTC). Em falha, orienta o usuário."""
    ultimo = None
    for i in range(retries):
        try:
            return pymysql.connect(
                **CFG, charset="utf8mb4", autocommit=True,
                cursorclass=pymysql.cursors.DictCursor,
                client_flag=CLIENT.FOUND_ROWS,              # rowcount = linhas casadas
                init_command="SET time_zone = '+00:00'",
                connect_timeout=5)
        except pymysql.MySQLError as e:
            ultimo = e
    raise SystemExit(
        f"\nNão foi possível conectar ao MySQL em {CFG['host']}:{CFG['port']} "
        f"(usuário '{CFG['user']}', banco '{CFG['database']}').\n  Erro: {ultimo}\n"
        "  1) O MySQL está rodando?  2) Você executou 'mysql -u root -p < criar_banco.sql'?\n"
        "  3) Se usar outras credenciais, defina SCADA_DB_HOST/PORT/USER/PASSWORD/NAME.\n")


def init_schema(conn):
    with conn.cursor() as cur:
        for stmt in open(SCHEMA, encoding="utf-8").read().split(";\n"):
            if any(l.strip() and not l.strip().startswith("--") for l in stmt.splitlines()):
                cur.execute(stmt)
        for tag, (tipo, desc, estado) in EQUIPAMENTOS.items():
            cur.execute("""INSERT INTO equipamentos (tag, tipo, descricao, estado) VALUES (%s,%s,%s,%s)
                           ON DUPLICATE KEY UPDATE tipo=VALUES(tipo), descricao=VALUES(descricao)""",
                        (tag, tipo, desc, estado))
        for tag, (desc, un, ll, l, h, hh) in SENSORES.items():
            cur.execute("""INSERT INTO sensores (tag, descricao, unidade, limite_ll, limite_l, limite_h, limite_hh)
                           VALUES (%s,%s,%s,%s,%s,%s,%s)
                           ON DUPLICATE KEY UPDATE descricao=VALUES(descricao), unidade=VALUES(unidade),
                               limite_ll=VALUES(limite_ll), limite_l=VALUES(limite_l),
                               limite_h=VALUES(limite_h), limite_hh=VALUES(limite_hh)""",
                        (tag, desc, un, ll, l, h, hh))


# ----------------------------------------------------------------------
#  Usado pelo simulador
# ----------------------------------------------------------------------
def restaurar_estado(conn, plant):
    """Retoma o último estado conhecido (equipamentos e sensores) após reiniciar."""
    with conn.cursor() as cur:
        cur.execute("SELECT tag, estado FROM equipamentos")
        for r in cur.fetchall():
            plant.estado[r["tag"]] = r["estado"]
        cur.execute("SELECT tag, valor_atual, estado_alarme FROM sensores WHERE valor_atual IS NOT NULL")
        for r in cur.fetchall():
            plant.valor[r["tag"]] = r["valor_atual"]
            plant.alarme[r["tag"]] = r["estado_alarme"]


def comandos_pendentes(conn):
    with conn.cursor() as cur:
        cur.execute("""SELECT id, equipamento, comando, origem
                         FROM fila_comandos WHERE status='PENDENTE' ORDER BY id""")
        return cur.fetchall()


def finalizar_comando(conn, cid, ok, resultado):
    with conn.cursor() as cur:
        cur.execute(f"UPDATE fila_comandos SET status=%s, resultado=%s, executado_em={NOW} WHERE id=%s",
                    ("EXECUTADO" if ok else "REJEITADO", resultado[:300], cid))


def gravar_eventos(conn, eventos):
    if not eventos:
        return
    with conn.cursor() as cur:
        cur.executemany("INSERT INTO log_eventos (severidade, tag, codigo, mensagem) VALUES (%s,%s,%s,%s)",
                        [(s, t, c, m[:500]) for s, t, c, m in eventos])
    for sev, tag, cod, msg in eventos:
        print(f"[{sev:7}] {tag}: {msg}")


def gravar_estado(conn, plant, gravar_historico):
    ts = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S.%f")[:-3]
    conn.begin()
    try:
        with conn.cursor() as cur:
            for tag in SENSORES:
                cur.execute(f"UPDATE sensores SET valor_atual=%s, estado_alarme=%s, atualizado_em={NOW} WHERE tag=%s",
                            (plant.valor[tag], plant.alarme[tag], tag))
            for tag, estado in plant.estado.items():
                cur.execute(f"UPDATE equipamentos SET estado=%s, atualizado_em={NOW} WHERE tag=%s AND estado<>%s",
                            (estado, tag, estado))
            if gravar_historico:
                cur.executemany("INSERT INTO leituras_sensores (ts, tag, valor) VALUES (%s,%s,%s)",
                                [(ts, t, plant.valor[t]) for t in SENSORES])
        conn.commit()
    except Exception:
        conn.rollback()
        raise


# ----------------------------------------------------------------------
#  Usado pela API (uma conexão por thread)
# ----------------------------------------------------------------------
_local = threading.local()


def _conn():
    c = getattr(_local, "c", None)
    if c is None:
        c = _local.c = connect()
    else:
        c.ping(reconnect=True)        # recupera conexões encerradas por inatividade
    return c


def _json_safe(row):
    """Datas -> ISO-8601 UTC com 'Z'; Decimal -> float."""
    for k, v in row.items():
        if isinstance(v, datetime):
            row[k] = v.isoformat(timespec="milliseconds") + "Z"
        elif isinstance(v, Decimal):
            row[k] = float(v)
    return row


def sql(query, params=(), one=False):
    """SELECT -> lista de dicts (ou um dict/None se one=True)."""
    with _conn().cursor() as cur:
        cur.execute(query, params)
        rows = [_json_safe(r) for r in cur.fetchall()]
    return (rows[0] if rows else None) if one else rows


def run(query, params=()):
    """INSERT/UPDATE -> (linhas afetadas, último id)."""
    with _conn().cursor() as cur:
        cur.execute(query, params)
        return cur.rowcount, cur.lastrowid
