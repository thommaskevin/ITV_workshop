# SCADA simulado — planta industrial em Python + FastAPI + MySQL (visão 3D interativa)

Simulação de uma planta com sensores, atuadores, log de eventos e registro de ocorrências dos operadores,
com IHM web em **3D interativo** (Three.js, 100% offline) e API REST. Tudo local, sem Docker.

```
┌────────────────────────── processo Python (uvicorn) ──────────────────────────┐
│  simulador.py (thread)  ◄── fila_comandos ──  app.py (FastAPI)  ◄── IHM 3D/2D │
│  plant.py (física)      ──► leituras/logs ──►                    └─ /docs     │
└───────────────────────────────────┬───────────────────────────────────────────┘
                                    ▼
                                  MySQL
```

## A planta

```
[XV-101] → ( TQ-01 ) → [P-101 | P-102] → [XV-102] → processo
 entrada    LT-101       recalque          saída
            TT-101       FT-101, PT-101
```

| Tag | Tipo | Estados / comandos |
|---|---|---|
| P-101, P-102 | Bomba | LIGADA / DESLIGADA / FALHA · `LIGAR` `DESLIGAR` `RESETAR` |
| XV-101, XV-102 | Válvula | ABERTA / FECHADA · `ABRIR` `FECHAR` |
| LT-101 | Nível (%) | alarmes LL 10 · L 25 · H 85 · HH 95 |
| FT-101 | Vazão (m³/h) | — |
| PT-101 | Pressão (bar) | H 6.5 · HH 8.0 |
| TT-101 | Temperatura (°C) | H 55 · HH 70 |

**Intertravamentos** (geram evento CRÍTICO): nível ≤ 10% → desliga bombas · pressão ≥ 8 bar ou
temperatura ≥ 70 °C → desliga bombas · nível ≥ 95% → fecha XV-101.
**Comandos rejeitados:** ligar bomba com nível < 15%, com XV-102 fechada ou em FALHA; abrir XV-101 com nível ≥ 95%.
Há falha aleatória rara de bombas e o botão "Simular falha" na IHM.

> Demonstração: ligue P-101, depois feche a XV-102 → a pressão sobe, dispara H, HH e o trip das bombas.

## Como rodar

Requer Python 3.9+ e um servidor **MySQL 8** (ou MariaDB recente) instalado na máquina.

**1) Instale o MySQL** (se ainda não tiver): Windows — [MySQL Installer](https://dev.mysql.com/downloads/installer/);
Ubuntu/Debian — `sudo apt install mysql-server`; macOS — `brew install mysql && brew services start mysql`.

**2) Crie o banco e o usuário** (uma única vez; ajuste `-u root -p` conforme sua instalação):

```bash
mysql -u root -p < criar_banco.sql
```

**3) Rode a aplicação:**

```bash
python -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app:app --port 8000
```

- IHM: http://localhost:8000
- Documentação interativa da API: http://localhost:8000/docs

As tabelas são criadas automaticamente na primeira execução (`schema.sql`). Se o MySQL não estiver acessível, a
aplicação mostra uma mensagem explicando o que verificar.

Variáveis de ambiente (opcionais): `SCADA_DB_HOST` (127.0.0.1), `SCADA_DB_PORT` (3306), `SCADA_DB_USER` (scada),
`SCADA_DB_PASSWORD` (scada), `SCADA_DB_NAME` (scada), `TICK_S` (passo da simulação, 1 s) e `GRAVAR_A_CADA`
(ticks entre gravações no histórico, 2 → ~170 mil linhas/dia). **Troque a senha do usuário `scada`** fora de testes.

> Rode **uma única instância** (um worker). Cada instância iniciaria seu próprio simulador no mesmo banco.

## A IHM

- **Planta 3D (padrão):** tanque de vidro com nível real, bombas com ventilador girando, válvulas com volante que
  gira ao abrir/fechar, manômetro com ponteiro, indicador de nível, medidor de vazão e esferas de fluxo percorrendo a
  tubulação. Lâmpadas e rótulos mudam por estado; alarmes acendem o tanque (âmbar/vermelho pulsante).
  - **Arrastar** gira · **roda** dá zoom · **botão direito** move · **clique** em bomba/válvula abre o painel de comando
  - Botões de vista: Visão geral, Tanque, Bombas, Saída, Planta (topo) · "Girar" (rotação automática) · Tela cheia
  - O botão **2D** alterna para o diagrama de processo plano (útil em máquinas sem aceleração gráfica; a IHM
    volta sozinha ao 2D se o navegador não tiver WebGL)
- **Tendências:** gráficos dos 4 sensores (5 min a 24 h) com as linhas de limite de alarme.
- **Alarmes & Log:** eventos filtráveis, com reconhecimento individual ou em massa.
- **Ocorrências:** formulário dos operadores, com ciclo ABERTA → EM ANDAMENTO → ENCERRADA.

O nome do operador no topo é usado em comandos, reconhecimentos e ocorrências.
A cena 3D usa Three.js r160 (licença MIT), já incluído em `static/vendor/` — não precisa de internet.

## API REST

| Método | Rota | Descrição |
|---|---|---|
| GET | `/api/estado` | Equipamentos, sensores e alarmes pendentes |
| GET | `/api/historico/{tag}?minutos=15` | Série histórica reduzida (~400 pontos) |
| POST | `/api/comandos` | `{equipamento, comando, operador}` → aguarda e devolve EXECUTADO/REJEITADO |
| GET | `/api/comandos` | Últimos comandos |
| GET | `/api/eventos` | Log (`apenas_alarmes`, `severidade`, `nao_reconhecidos`, `horas`, `limite`) |
| POST | `/api/eventos/{id}/reconhecer` · `/api/eventos/reconhecer-todos` | Reconhecimento |
| GET/POST | `/api/ocorrencias` | Listar / registrar |
| PATCH | `/api/ocorrencias/{id}` | Alterar status |
| POST | `/api/simulacao/falha` | Injeta falha em bomba |

## Banco de dados (MySQL, InnoDB, datas em UTC)

`equipamentos`, `sensores`, `leituras_sensores` (histórico), `fila_comandos`, `log_eventos`, `ocorrencias` e as views
`v_estado_planta` e `v_leituras_horarias`. Os comandos passam sempre pela tabela `fila_comandos` (a API insere, o
simulador executa e grava o resultado). Para integrar um agente externo no futuro (n8n, por exemplo), o caminho mais
simples é a API REST acima ou o acesso direto às tabelas/views com um usuário MySQL de permissões restritas.

## Estrutura

```
app.py              FastAPI (rotas + serve a IHM)
simulador.py        thread do loop SCADA
plant.py            modelo físico, intertravamentos e alarmes
db.py               acesso ao MySQL (PyMySQL)
schema.sql          tabelas e views
criar_banco.sql     cria banco e usuário (rodar uma vez como root)
static/index.html   IHM (abas, tendências, alarmes, ocorrências)
static/planta3d.js  cena 3D (Three.js)
static/vendor/      Three.js, OrbitControls, CSS2DRenderer (offline)
```
