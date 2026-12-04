 <div align="center">

  <img src="./figures/logo-vale.png" alt="Instituto Tecnológico Vale" height="100">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="./figures/logo-ufrn-ceres.png" alt="UFRN CERES" height="100">

  # Indústria Agentiva
  ### Projetando Sistemas Inteligentes com Agentes de IA

  **Workshop | Instituto Tecnológico Vale**

  Sistemas multiagentes, LLMs locais e integração com ambientes industriais.

  [![Python](https://img.shields.io/badge/Python-3.10%2B-blue?logo=python)](https://www.python.org/)
  [![n8n](https://img.shields.io/badge/Automation-n8n-orange?logo=n8n)](https://n8n.io/)
  [![Ollama](https://img.shields.io/badge/LLM-Ollama-black?logo=ollama)](https://ollama.com/)
  [![Telegram](https://img.shields.io/badge/Interface-Telegram-26A5E4?logo=telegram)](https://telegram.org/)
  [![FastAPI](https://img.shields.io/badge/API-FastAPI-009688?logo=fastapi)](https://fastapi.tiangolo.com/)

</div>

---


# Thommas Kevin Sales Flores

**Professor Assistente | Departamento de Computação e Tecnologia (DCT)**

Universidade Federal do Rio Grande do Norte (UFRN)

Centro de Ensino Superior do Seridó (CERES) – Caicó/RN




[**Currículo Lattes (CNPq)**](http://lattes.cnpq.br/0630479458408181)

**Contato:** [thommas.flores@ufrn.br](mailto\:thommas.flores@ufrn.br)

---



## Sobre o Workshop

O workshop apresenta uma abordagem prática para o desenvolvimento de sistemas agentivos aplicados à indústria, explorando a integração de agentes de inteligência artificial com ambientes de automação e supervisão industrial. A proposta consiste em desenvolver uma **arquitetura multiagente** capaz de interagir com diferentes fontes de informação de uma planta industrial, incluindo sistemas de controle, alarmes, registros operacionais (logs) e ocorrências reportadas por supervisores.

Serão explorados conceitos de memória, integração de modelos de linguagem locais utilizando Ollama e mecanismos de RAG (*Retrieval-Augmented Generation*) para consulta contextualizada a manuais operacionais, procedimentos técnicos e normas. Além disso, serão abordadas estratégias de comunicação e colaboração entre agentes, integração com ferramentas externas e interfaces conversacionais por meio do Telegram.

Ao longo da atividade, os participantes terão contato com a construção de agentes capazes de interpretar solicitações, recuperar conhecimentos técnicos, analisar eventos operacionais, compartilhar informações e fornecer suporte contextualizado à tomada de decisão. O objetivo é demonstrar o potencial das arquiteturas agentivas na construção de ambientes industriais mais inteligentes, integrados e autônomos.

## Objetivos

- Compreender os fundamentos de agentes de Inteligência Artificial e arquiteturas multiagentes.
- Desenvolver agentes especializados para diferentes atividades industriais.
- Integrar modelos de linguagem locais utilizando Ollama.
- Construir workflows de automação e orquestração utilizando n8n.
- Implementar memória e mecanismos de RAG para consulta a documentos técnicos.
- Integrar agentes a APIs e ferramentas externas.
- Desenvolver interfaces conversacionais utilizando Telegram.
- Explorar aplicações de IA para monitoramento, análise de alarmes, ocorrências e suporte à operação industrial.

---

## 1. Planta Industrial Simulada

O projeto utiliza uma planta industrial simulada para demonstrar como agentes de IA podem interagir com informações provenientes de um ambiente de supervisão industrial.

A planta representa um processo composto por tanque, tubulações, válvulas, bombas e instrumentos de medição, permitindo acompanhar variáveis e estados operacionais.

<div align="center">
  <img src="/figures/scada-synoptic.png" alt="Sinótico tridimensional da planta industrial simulada" width="95%">
  <p><em>Figura 1. Ambiente de supervisão da planta industrial simulada.</em></p>
</div>

### Elementos monitorados

| Elemento | Identificação | Informação |
|---|---|---|
| Tanque | TQ-01 | Nível do tanque |
| Transmissor de nível | LT-101 | Nível percentual |
| Transmissor de temperatura | TT-101 | Temperatura |
| Transmissor de pressão | PT-101 | Pressão |
| Medidor de vazão | FT-101 | Vazão |
| Válvulas | XV-101 / XV-102 | Estado operacional |
| Bomba | P-101 | Estado de funcionamento |

A aplicação disponibiliza informações operacionais que podem ser consultadas pelos agentes por meio de ferramentas HTTP e APIs.

### Funcionalidades do ambiente

- Visualização sinótica em 2D e 3D.
- Monitoramento de variáveis do processo.
- Consulta ao histórico de informações.
- Visualização de alarmes e registros operacionais.
- Registro e acompanhamento de ocorrências.
- Simulação de condições e eventos operacionais.

---

## 2. Arquitetura Multiagente

A solução utiliza o **n8n como plataforma de orquestração**, conectando agentes especializados, modelos de linguagem locais, memória, ferramentas externas e a API da planta industrial.

<div align="center">
  <img src="./figures/multiagent-architecture.png" alt="Arquitetura do sistema multiagente industrial desenvolvido no n8n" width="100%">
  <p><em>Figura 2. Arquitetura multiagente e integração dos componentes do sistema.</em></p>
</div>

### Agente Orquestrador

Responsável por interpretar as solicitações, identificar o contexto, selecionar os agentes especializados e organizar as respostas.

### Agentes especializados

| Agente | Responsabilidade |
|---|---|
| Monitoramento | Consultar variáveis e estados da planta. |
| Alarmes | Consultar, interpretar e contextualizar alarmes. |
| Operação | Consultar informações e apoiar atividades operacionais. |
| Ocorrências | Registrar, consultar e acompanhar ocorrências. |
| Simulação | Interagir com funcionalidades do simulador. |
| Documentos | Consultar manuais, procedimentos e documentos técnicos utilizando RAG. |
| Web | Recuperar informações externas quando necessário. |

### Componentes transversais

- **Memória:** mantém informações contextuais relevantes para as interações.
- **LLM:** fornece capacidade de interpretação e geração de respostas.
- **Tools:** permitem que os agentes interajam com APIs e serviços externos.
- **RAG:** permite recuperar informações relevantes de documentos técnicos.
- **Orquestração:** coordena a comunicação e a colaboração entre os agentes.

---

## 3. Tecnologias utilizadas

| Tecnologia | Aplicação |
|---|---|
| [n8n](https://n8n.io/) | Construção e orquestração dos workflows multiagentes. |
| [Ollama](https://ollama.com/) | Execução local de modelos de linguagem. |
| [Qwen 2.5](https://ollama.com/library/qwen2.5) | Modelo de linguagem local utilizado no ambiente. |
| [Telegram](https://telegram.org/) | Interface conversacional para interação com o sistema. |
| [ngrok](https://ngrok.com/) | Exposição controlada do serviço local para recebimento de webhooks. |
| [Python](https://www.python.org/) | Implementação do ambiente de simulação e serviços auxiliares. |
| [FastAPI](https://fastapi.tiangolo.com/) | Disponibilização das funcionalidades da planta por meio de API HTTP. |
| SQL | Persistência e consulta de informações operacionais. |

### Arquitetura de execução

O ambiente foi concebido para execução local, sem necessidade de utilizar Docker.

```text
                  OPERADOR
                     |
                     v
                  TELEGRAM
                     |
                     v
                   NGROK
                     |
                     v
                 n8n LOCAL
                     |
              AGENTE ORQUESTRADOR
                     |
       +-------------+-------------+
       |             |             |
       v             v             v
   MONITORAMENTO  ALARMES       OPERAÇÃO
       |             |             |
       +-------------+-------------+
                     |
              AGENTES ESPECIALIZADOS
                     |
          +----------+----------+
          |                     |
          v                     v
      OLLAMA LOCAL          API INDUSTRIAL
      (LLM LOCAL)           (FASTAPI)
          |                     |
          v                     v
      MODELO LLM          PLANTA SIMULADA
          |
          v
     MEMÓRIA E RAG
          |
          v
     RESPOSTA AO OPERADOR
```

---

## 4. Fluxo de funcionamento

O sistema utiliza diferentes mecanismos de interação para permitir que os agentes trabalhem de maneira coordenada.

**1. Entrada de informações**

O operador envia uma mensagem pelo Telegram ou o sistema inicia uma execução programada de monitoramento.

**2. Interpretação**

O agente orquestrador recebe a solicitação e utiliza o modelo de linguagem para interpretar a intenção e identificar o contexto.

**3. Seleção dos agentes**

O orquestrador direciona a demanda aos agentes especializados, conforme a natureza da solicitação.

**4. Consulta às ferramentas**

Os agentes utilizam ferramentas HTTP para consultar a API industrial, acessar informações operacionais e recuperar documentos.

**5. Compartilhamento de contexto**

As informações recuperadas são utilizadas para complementar o contexto da análise e apoiar a colaboração entre os agentes.

**6. Resposta**

O sistema consolida os resultados e apresenta uma resposta contextualizada ao operador por meio do Telegram ou da interface de chat.

**7. Monitoramento programado**

Workflows agendados podem executar verificações periódicas, identificar condições anormais e comunicar eventos relevantes.

---

## 5. Instalação e configuração

### Pré-requisitos

- Python 3.10 ou superior.
- Node.js e npm.
- Ollama instalado.
- Conta no Telegram.
- Conta no ngrok.
- n8n instalado localmente.
- Git para gerenciamento do projeto.

### 5.1. Instalar o Ollama

Acesse:

https://ollama.com/download

Após instalar, execute:

```bash
ollama --version
```

Baixe o modelo utilizado no workshop:

```bash
ollama pull qwen2.5:14b
```

Execute o modelo:

```bash
ollama run qwen2.5:14b
```

O serviço local do Ollama disponibiliza sua API, por padrão, em:

```text
http://localhost:11434
```

### 5.2. Instalar o n8n localmente

Com Node.js e npm instalados:

```bash
npm install -g n8n
```

Inicie o n8n:

```bash
n8n start
```

A interface estará disponível em:

```text
http://localhost:5678
```

### 5.3. Configurar o ngrok

Acesse:

https://ngrok.com/

Crie uma conta e obtenha seu Authtoken no painel de configuração.

Configure a autenticação:

```bash
ngrok config add-authtoken SEU_AUTHTOKEN
```

Exponha o serviço local do n8n:

```bash
ngrok http 5678
```

Utilize o endereço HTTPS gerado para configurar os webhooks do Telegram.

**Importante:** o endereço gratuito do ngrok pode mudar quando uma nova sessão é iniciada. Nesse caso, os webhooks precisam ser atualizados.

### 5.4. Configurar o Telegram

1. Acesse o Telegram.
2. Converse com o BotFather.
3. Crie um bot utilizando `/newbot`.
4. Copie o token disponibilizado.
5. Configure as credenciais do Telegram no n8n.
6. Utilize a URL HTTPS disponibilizada pelo ngrok para integrar o webhook.

**Segurança:** mantenha tokens, credenciais e chaves de API fora dos arquivos versionados no GitHub.

---

## 6. Estrutura do projeto

```text
scada_project/
│
├── agent_llama/
│   └── agente_tutorial.ipynb
│
├── docs/
│   ├── papers/
│   ├── figures/
│   │   ├── logo-vale.png
│   │   ├── logo-ufrn-ceres.png
│   │   ├── scada-synoptic.png
│   │   └── multiagent-architecture.png
│   └── Palestra_Sistemas_Generativos.pdf
│
├── scada_simulation/
│   ├── static/
│   ├── app.py
│   ├── criar_banco.sql
│   ├── db.py
│   ├── documet.ipynb
│   ├── openapi.json
│   ├── plant.py
│   ├── README.md
│   ├── requirements.txt
│   ├── schema.sql
│   └── simulador.py
│
├── .gitignore
└── README.md
```

A estrutura apresenta os principais diretórios do projeto, incluindo os notebooks didáticos, os materiais de referência, os recursos visuais e a implementação do ambiente de simulação industrial.

---

## 7. Resultados esperados

Ao final do workshop, os participantes deverão compreender e experimentar a construção de uma arquitetura multiagente aplicada à indústria.

Entre os resultados esperados estão:

- Um ambiente industrial simulado integrado a uma API.
- Um workflow de orquestração desenvolvido no n8n.
- Agentes especializados para diferentes funcionalidades industriais.
- Integração com um modelo de linguagem executado localmente.
- Consulta contextualizada a documentos técnicos utilizando RAG.
- Comunicação entre o sistema e operadores por meio do Telegram.
- Execução de rotinas automatizadas de monitoramento.

### Considerações sobre segurança operacional

O ambiente desenvolvido possui finalidade didática e experimental.

As respostas geradas pelos agentes devem ser consideradas informações de apoio à decisão, não substituindo os sistemas de controle industrial, os procedimentos operacionais ou a avaliação dos profissionais responsáveis.

A execução de comandos que possam alterar o processo industrial deve depender de autorização explícita do operador e de mecanismos de validação apropriados.

---

## 8. Referências e materiais complementares

### Engenharia de Prompt

1. [Prompt Engineering Overview – Anthropic](https://platform.claude.com/docs/pt-BR/build-with-claude/prompt-engineering/overview)

2. [Claude Prompting Best Practices – Anthropic](https://platform.claude.com/docs/pt-BR/build-with-claude/prompt-engineering/claude-prompting-best-practices)

3. [Best Practices for Prompt Engineering – Claude](https://claude.com/resources/articles/best-practices-for-prompt-engineering)

### Documentação das tecnologias

- [n8n Documentation](https://docs.n8n.io/)
- [Ollama Documentation](https://docs.ollama.com/)
- [Telegram Bot API](https://core.telegram.org/bots/api)
- [ngrok Documentation](https://ngrok.com/docs/)
- [FastAPI Documentation](https://fastapi.tiangolo.com/)

# 📄 License

This project is licensed under the [MIT License](LICENSE) – © 2026.


