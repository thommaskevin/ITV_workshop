"""
Modelo físico simplificado da planta (sem acesso a banco de dados).

  [XV-101] --> ( TQ-01 ) --> [P-101 / P-102] --> [XV-102] --> processo
   entrada      LT-101         recalque            saída
                TT-101         FT-101, PT-101

Sensores:  LT-101 nível (%), FT-101 vazão (m3/h), PT-101 pressão (bar), TT-101 temperatura (°C)
"""
import random

EQUIPAMENTOS = {
    "P-101":  ("BOMBA",   "Bomba de recalque 1",                  "DESLIGADA"),
    "P-102":  ("BOMBA",   "Bomba de recalque 2 (reserva)",        "DESLIGADA"),
    "XV-101": ("VALVULA", "Válvula de entrada do tanque TQ-01",   "ABERTA"),
    "XV-102": ("VALVULA", "Válvula de saída para o processo",     "ABERTA"),
}

# tag: (descrição, unidade, LL, L, H, HH)
SENSORES = {
    "LT-101": ("Nível do tanque TQ-01",    "%",    10, 25, 85, 95),
    "FT-101": ("Vazão de recalque",        "m3/h", None, None, None, None),
    "PT-101": ("Pressão de descarga",      "bar",  None, None, 6.5, 8.0),
    "TT-101": ("Temperatura do fluido",    "°C",   None, None, 55, 70),
}

DEADBAND = {"LT-101": 2.0, "PT-101": 0.3, "TT-101": 2.0}

# Parâmetros físicos
VAZAO_ENTRADA_PCT_S = 0.8     # %/s de enchimento com XV-101 aberta
VAZAO_BOMBA_PCT_S   = 0.6     # %/s de esvaziamento por bomba
VAZAO_BOMBA_M3H     = 55.0
AMBIENTE_C          = 28.0
PROB_FALHA_BOMBA    = 0.0004  # por tick, por bomba ligada


def _clamp(v, lo, hi):
    return max(lo, min(hi, v))


class Plant:
    def __init__(self):
        self.estado = {tag: v[2] for tag, v in EQUIPAMENTOS.items()}
        self.valor = {"LT-101": 60.0, "FT-101": 0.0, "PT-101": 0.0, "TT-101": AMBIENTE_C}
        self.alarme = {tag: "NORMAL" for tag in SENSORES}
        self.eventos = []          # (severidade, tag, codigo, mensagem) -> drenado pelo simulador
        self._falhas_forcadas = []  # tags de bombas a falhar no próximo passo (demonstração)

    # ------------------------------------------------------------------
    def _evento(self, sev, tag, codigo, msg):
        self.eventos.append((sev, tag, codigo, msg))

    def drenar_eventos(self):
        ev, self.eventos = self.eventos, []
        return ev

    # ------------------------------------------------------------------
    #  Comandos (vindos da fila / operador / agente)
    # ------------------------------------------------------------------
    def executar(self, tag, comando, origem="?"):
        """Retorna (ok, mensagem)."""
        comando = comando.strip().upper()
        if tag not in EQUIPAMENTOS:
            return False, f"Equipamento {tag} inexistente"
        tipo = EQUIPAMENTOS[tag][0]
        atual = self.estado[tag]
        nivel = self.valor["LT-101"]

        if tipo == "BOMBA":
            if comando == "LIGAR":
                if atual == "FALHA":
                    return self._rej(tag, comando, origem, "Bomba em FALHA; use RESETAR antes")
                if atual == "LIGADA":
                    return True, "Bomba já estava LIGADA"
                if nivel < 15:
                    return self._rej(tag, comando, origem, f"Intertravamento: nível baixo ({nivel:.1f}%)")
                if self.estado["XV-102"] != "ABERTA":
                    return self._rej(tag, comando, origem, "Intertravamento: XV-102 fechada (risco de dead-head)")
                self.estado[tag] = "LIGADA"
            elif comando == "DESLIGAR":
                if atual == "DESLIGADA":
                    return True, "Bomba já estava DESLIGADA"
                self.estado[tag] = "DESLIGADA"
            elif comando == "RESETAR":
                if atual != "FALHA":
                    return True, "Bomba não estava em falha"
                self.estado[tag] = "DESLIGADA"
            else:
                return self._rej(tag, comando, origem, f"Comando {comando} inválido para BOMBA")
        else:  # VALVULA
            if comando == "ABRIR":
                if atual == "ABERTA":
                    return True, "Válvula já estava ABERTA"
                if tag == "XV-101" and nivel >= 95:
                    return self._rej(tag, comando, origem, f"Intertravamento: nível muito alto ({nivel:.1f}%)")
                self.estado[tag] = "ABERTA"
            elif comando == "FECHAR":
                if atual == "FECHADA":
                    return True, "Válvula já estava FECHADA"
                self.estado[tag] = "FECHADA"
            else:
                return self._rej(tag, comando, origem, f"Comando {comando} inválido para VALVULA")

        self._evento("INFO", tag, "COMANDO", f"{comando} executado em {tag} (origem: {origem}). Novo estado: {self.estado[tag]}")
        return True, f"{tag} agora {self.estado[tag]}"

    def _rej(self, tag, comando, origem, motivo):
        self._evento("AVISO", tag, "COMANDO_REJEITADO", f"{comando} em {tag} rejeitado (origem: {origem}): {motivo}")
        return False, motivo

    def injetar_falha(self, tag):
        """Força uma falha em bomba (para testes/demonstração). Thread-safe (append atômico)."""
        if tag not in EQUIPAMENTOS or EQUIPAMENTOS[tag][0] != "BOMBA":
            return False
        self._falhas_forcadas.append(tag)
        return True

    # ------------------------------------------------------------------
    #  Passo de simulação
    # ------------------------------------------------------------------
    def step(self, dt=1.0):
        while self._falhas_forcadas:
            b = self._falhas_forcadas.pop()
            self.estado[b] = "FALHA"
            self._evento("CRITICO", b, "FALHA_BOMBA", f"Falha injetada manualmente na bomba {b}")
        bombas_on = [t for t, e in EQUIPAMENTOS.items()
                     if e[0] == "BOMBA" and self.estado[t] == "LIGADA"]
        n = len(bombas_on)
        entrada = self.estado["XV-101"] == "ABERTA"
        saida = self.estado["XV-102"] == "ABERTA"

        # Falhas aleatórias
        for b in bombas_on:
            if random.random() < PROB_FALHA_BOMBA:
                self.estado[b] = "FALHA"
                self._evento("CRITICO", b, "FALHA_BOMBA", f"Falha de acionamento/sobrecarga na bomba {b}")
        bombas_on = [b for b in bombas_on if self.estado[b] == "LIGADA"]
        n = len(bombas_on)

        # Nível
        q_in = VAZAO_ENTRADA_PCT_S if entrada else 0.0
        q_out = VAZAO_BOMBA_PCT_S * n if (n and saida) else 0.0
        self.valor["LT-101"] = _clamp(self.valor["LT-101"] + (q_in - q_out) * dt + random.gauss(0, 0.05), 0, 100)

        # Vazão
        vazao = VAZAO_BOMBA_M3H * n if saida else 0.0
        self.valor["FT-101"] = max(0.0, vazao + (random.gauss(0, 0.8) if vazao else 0))

        # Pressão (dead-head sobe muito)
        if n == 0:
            alvo = 0.0
        elif saida:
            alvo = 4.2 + 0.3 * (n - 1)
        else:
            alvo = 9.0
        p = self.valor["PT-101"]
        self.valor["PT-101"] = max(0.0, p + (alvo - p) * 0.25 + random.gauss(0, 0.03 if n else 0))

        # Temperatura
        aquec = 0.25 if (n and not saida) else 0.02 * n
        t = self.valor["TT-101"]
        self.valor["TT-101"] = t + aquec * dt - 0.03 * (t - AMBIENTE_C) * dt + random.gauss(0, 0.02)

        self._intertravamentos()
        self._alarmes()

    # ------------------------------------------------------------------
    def _intertravamentos(self):
        nivel, pres, temp = self.valor["LT-101"], self.valor["PT-101"], self.valor["TT-101"]
        for b in [t for t, e in EQUIPAMENTOS.items() if e[0] == "BOMBA"]:
            if self.estado[b] != "LIGADA":
                continue
            motivo = None
            if nivel <= 10:
                motivo = f"nível muito baixo ({nivel:.1f}%) - proteção contra funcionamento a seco"
            elif pres >= 8.0:
                motivo = f"pressão muito alta ({pres:.2f} bar)"
            elif temp >= 70:
                motivo = f"temperatura muito alta ({temp:.1f} °C)"
            if motivo:
                self.estado[b] = "DESLIGADA"
                self._evento("CRITICO", b, "TRIP_INTERTRAVAMENTO", f"Bomba {b} desligada por intertravamento: {motivo}")
        if nivel >= 95 and self.estado["XV-101"] == "ABERTA":
            self.estado["XV-101"] = "FECHADA"
            self._evento("CRITICO", "XV-101", "TRIP_INTERTRAVAMENTO",
                         f"XV-101 fechada por intertravamento: nível muito alto ({nivel:.1f}%)")

    def _alarmes(self):
        for tag, (desc, un, ll, l, h, hh) in SENSORES.items():
            if ll is None and l is None and h is None and hh is None:
                continue
            v = self.valor[tag]
            atual = self.alarme[tag]
            db = DEADBAND.get(tag, 0)
            # histerese: se já está no estado, só sai ao cruzar limite +/- deadband
            def pass_low(lim, st):  return lim is not None and v <= (lim + (db if atual == st else 0))
            def pass_high(lim, st): return lim is not None and v >= (lim - (db if atual == st else 0))
            if   pass_low(ll, "LL"):  novo = "LL"
            elif pass_low(l, "L"):    novo = "L"
            elif pass_high(hh, "HH"): novo = "HH"
            elif pass_high(h, "H"):   novo = "H"
            else:                     novo = "NORMAL"
            if novo != atual:
                self.alarme[tag] = novo
                nomes = {"LL": "MUITO BAIXO", "L": "BAIXO", "H": "ALTO", "HH": "MUITO ALTO"}
                if novo == "NORMAL":
                    self._evento("INFO", tag, f"{tag}_NORMALIZADO", f"{desc} normalizado ({v:.2f} {un})")
                else:
                    sev = "CRITICO" if novo in ("LL", "HH") else "AVISO"
                    self._evento(sev, tag, f"{tag}_{novo}", f"{desc} {nomes[novo]}: {v:.2f} {un}")
