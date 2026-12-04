"""Thread que executa o loop do SCADA: lê comandos -> simula -> grava estado, histórico e logs."""
import os
import threading
import time

import pymysql

import db as db
from plant import Plant

TICK_S = float(os.getenv("TICK_S", "1.0"))               # passo da simulação (s)
GRAVAR_A_CADA = int(os.getenv("GRAVAR_A_CADA", "2"))     # ticks entre gravações no histórico


class Simulador(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="simulador-scada")
        self.plant = Plant()
        self._parar = threading.Event()

    def parar(self):
        self._parar.set()

    def run(self):
        conn = db.connect()
        db.restaurar_estado(conn, self.plant)
        self.plant._evento("INFO", None, "SCADA_START", "Simulador SCADA iniciado")
        tick = 0
        while not self._parar.is_set():
            t0 = time.time()
            try:
                for c in db.comandos_pendentes(conn):
                    ok, msg = self.plant.executar(c["equipamento"], c["comando"], c["origem"])
                    db.finalizar_comando(conn, c["id"], ok, msg)
                self.plant.step(TICK_S)
                tick += 1
                db.gravar_eventos(conn, self.plant.drenar_eventos())
                db.gravar_estado(conn, self.plant, gravar_historico=(tick % GRAVAR_A_CADA == 0))
            except pymysql.MySQLError as e:      # ex.: conexão perdida
                print(f"[sim] erro de banco: {e} - tentando reconectar")
                try:
                    conn.ping(reconnect=True)
                except pymysql.MySQLError:
                    pass
            self._parar.wait(max(0.0, TICK_S - (time.time() - t0)))
        try:
            db.gravar_eventos(conn, [("INFO", None, "SCADA_STOP", "Simulador SCADA encerrado")])
        except Exception:
            pass
