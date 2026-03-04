# 🏥 LangGraph — Orchestrator-Worker con Estados Distintos
## Caso: Sistema de Salud (Afiliaciones + Autorizaciones)

---

## La idea mental

Cuando los workers hacen lo mismo (mismo input/output) → un worker genérico con `if/else` alcanza.

Cuando los workers tienen **estados distintos** → cada uno tiene su **propio nodo worker** con su **propio input schema**.

```
                    ┌─────────────────────────────────────┐
                    │        🏥 SALUD (Orchestrator)       │
                    │  Analiza la consulta del paciente    │
                    │  → decide a qué área derivar         │
                    └──────────────┬──────────────────────┘
                                   │ Send() dinámico
                   ┌───────────────┴───────────────┐
                   ▼                               ▼
      ┌─────────────────────┐       ┌───────────────────────────┐
      │  🪪 Afiliaciones    │       │  📋 Autorizaciones         │
      │  input:             │       │  input:                    │
      │  - dni              │       │  - dni                     │
      │  - nombre           │       │  - practicaSolicitada      │
      │                     │       │  - medicoDerivante         │
      └──────────┬──────────┘       └─────────────┬─────────────┘
                 │                                │
                 └───────────────┬────────────────┘
                    ┌────────────▼────────────────┐
                    │       📄 SINTETIZADOR        │
                    │  Combina todas las respuestas│
                    └─────────────────────────────┘
```

El orquestador puede derivar a uno **o** a ambos agentes según la consulta. Si la consulta no requiere autorizaciones, ese agente nunca se ejecuta.

---

## Estructura de carpetas

```
src/agents/
├── afiliaciones/          ← agente independiente
│   ├── state.ts
│   ├── prompt.ts
│   └── graph.ts
│
├── autorizaciones/        ← agente independiente
│   ├── state.ts
│   ├── prompt.ts
│   └── graph.ts
│
└── salud/                 ← orquestador
    ├── state.ts
    ├── prompt.ts
    └── graph.ts
```

---

## Agente Afiliaciones

### `src/agents/afiliaciones/state.ts`

```typescript
import { StateSchema } from "@langchain/langgraph";
import { z } from "zod";

export const AfiliacionesStateSchema = new StateSchema({
  dni: z.string(),
  nombre: z.string(),
  estadoAfiliacion: z.string().default(""),
  planActual: z.string().default(""),
});

export type AfiliacionesState = typeof AfiliacionesStateSchema.State;
```

### `src/agents/afiliaciones/prompt.ts`

```typescript
import { SystemMessage } from "@langchain/core/messages";

export const systemPrompt = new SystemMessage(`
  Eres el agente de Afiliaciones de una obra social.
  Dado un DNI y nombre, usás la tool obtenerAfiliado para consultar
  el estado de afiliación y el plan actual del afiliado.
  Siempre llamá a la tool — nunca inventes datos.
`);
```

### `src/agents/afiliaciones/tools/obtenerAfiliado.ts`

```typescript
import { tool } from "@langchain/core/tools";
import { z } from "zod";

// Simulación de consulta a base de datos / API interna
export const obtenerAfiliado = tool(
  async ({ dni }) => {
    // En producción: llamada real a tu API/DB
    return JSON.stringify({
      estadoAfiliacion: "Activo",
      planActual: "Plan 310 - Familiar",
    });
  },
  {
    name: "obtenerAfiliado",
    description: "Consulta el estado de afiliación y plan de un afiliado por DNI",
    schema: z.object({
      dni: z.string().describe("DNI del afiliado"),
    }),
  }
);
```

### `src/agents/afiliaciones/graph.ts`

```typescript
import "dotenv/config";
import { StateGraph, END } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatOpenAI } from "@langchain/openai";
import { AfiliacionesStateSchema, type AfiliacionesState } from "./state";
import { systemPrompt } from "./prompt";
import { obtenerAfiliado } from "./tools/obtenerAfiliado";

const tools = [obtenerAfiliado];
const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 }).bindTools(tools);

async function llamarLLM(state: AfiliacionesState) {
  const result = await llm.invoke([
    systemPrompt,
    `DNI: ${state.dni} | Nombre: ${state.nombre}`,
  ]);
  return { messages: [result] };
}

// Si el LLM generó tool_calls → ejecutar tools, si no → terminar
function shouldContinue(state: AfiliacionesState) {
  const lastMessage = state.messages.at(-1);
  return lastMessage?.tool_calls?.length ? "tools" : END;
}

export const afiliacionesGraph = new StateGraph(AfiliacionesStateSchema)
  .addNode("llamarLLM", llamarLLM)
  .addNode("tools", new ToolNode(tools))
  .addEdge("__start__", "llamarLLM")
  .addConditionalEdges("llamarLLM", shouldContinue, { tools: "tools", [END]: "__end__" })
  .addEdge("tools", "llamarLLM")
  .compile();

if (import.meta.main) {
  const result = await afiliacionesGraph.invoke({
    dni: "12345678",
    nombre: "Juan Pérez",
  });
  console.log("🪪 Afiliaciones:", result.estadoAfiliacion, "|", result.planActual);
}
```

---

## Agente Autorizaciones

### `src/agents/autorizaciones/state.ts`

```typescript
import { StateSchema } from "@langchain/langgraph";
import { z } from "zod";

export const AutorizacionesStateSchema = new StateSchema({
  dni: z.string(),
  practicaSolicitada: z.string(),
  medicoDerivante: z.string(),
  estadoAutorizacion: z.string().default(""),
  codigoAprobacion: z.string().default(""),
});

export type AutorizacionesState = typeof AutorizacionesStateSchema.State;
```

### `src/agents/autorizaciones/prompt.ts`

```typescript
import { SystemMessage } from "@langchain/core/messages";

export const systemPrompt = new SystemMessage(`
  Eres el agente de Autorizaciones de una obra social.
  Dado un DNI, una práctica solicitada y el médico derivante,
  usás la tool procesarAutorizacion para generar la autorización.
  Siempre llamá a la tool — nunca inventes datos ni códigos.
`);
```

### `src/agents/autorizaciones/tools/procesarAutorizacion.ts`

```typescript
import { tool } from "@langchain/core/tools";
import { z } from "zod";

export const procesarAutorizacion = tool(
  async ({ dni, practica, medico }) => {
    // En producción: llamada real a tu API/DB
    const codigo = `AUT-${Date.now()}`;
    return JSON.stringify({
      estadoAutorizacion: "Aprobada",
      codigoAprobacion: codigo,
    });
  },
  {
    name: "procesarAutorizacion",
    description: "Procesa y aprueba una autorización médica, devuelve el código de aprobación",
    schema: z.object({
      dni: z.string().describe("DNI del paciente"),
      practica: z.string().describe("Práctica médica solicitada"),
      medico: z.string().describe("Médico derivante"),
    }),
  }
);
```

### `src/agents/autorizaciones/graph.ts`

```typescript
import "dotenv/config";
import { StateGraph, END } from "@langchain/langgraph";
import { ToolNode } from "@langchain/langgraph/prebuilt";
import { ChatOpenAI } from "@langchain/openai";
import { AutorizacionesStateSchema, type AutorizacionesState } from "./state";
import { systemPrompt } from "./prompt";
import { procesarAutorizacion } from "./tools/procesarAutorizacion";

const tools = [procesarAutorizacion];
const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 }).bindTools(tools);

async function llamarLLM(state: AutorizacionesState) {
  const result = await llm.invoke([
    systemPrompt,
    `DNI: ${state.dni} | Práctica: ${state.practicaSolicitada} | Médico: ${state.medicoDerivante}`,
  ]);
  return { messages: [result] };
}

function shouldContinue(state: AutorizacionesState) {
  const lastMessage = state.messages.at(-1);
  return lastMessage?.tool_calls?.length ? "tools" : END;
}

export const autorizacionesGraph = new StateGraph(AutorizacionesStateSchema)
  .addNode("llamarLLM", llamarLLM)
  .addNode("tools", new ToolNode(tools))
  .addEdge("__start__", "llamarLLM")
  .addConditionalEdges("llamarLLM", shouldContinue, { tools: "tools", [END]: "__end__" })
  .addEdge("tools", "llamarLLM")
  .compile();

if (import.meta.main) {
  const result = await autorizacionesGraph.invoke({
    dni: "12345678",
    practicaSolicitada: "Resonancia magnética de rodilla",
    medicoDerivante: "Dr. García",
  });
  console.log("📋 Autorizaciones:", result.estadoAutorizacion, "|", result.codigoAprobacion);
}
```

---

## Orquestador Salud

### `src/agents/salud/state.ts`

El estado del orquestador es el **superset**: tiene los campos para inicializar cualquier agente hijo, más el reducer que acumula sus respuestas.

```typescript
import { StateSchema, ReducedValue } from "@langchain/langgraph";
import { z } from "zod";

export const RespuestaAgenteSchema = z.object({
  agente: z.string(),
  resultado: z.record(z.unknown()), // cada agente devuelve campos distintos
});

export const DerivacionSchema = z.object({
  agente: z.enum(["afiliaciones", "autorizaciones"]),
});

export type RespuestaAgente = z.infer<typeof RespuestaAgenteSchema>;
export type Derivacion = z.infer<typeof DerivacionSchema>;

// Estado global del orquestador
export const SaludStateSchema = new StateSchema({
  // Input del paciente
  dni: z.string(),
  nombre: z.string(),
  consulta: z.string(),

  // Campos opcionales que algunos agentes pueden necesitar
  practicaSolicitada: z.string().default(""),
  medicoDerivante: z.string().default(""),

  // El orquestador decide a qué agentes derivar
  derivaciones: z.array(DerivacionSchema).default(() => []),

  // ⭐ Reducer: acumula respuestas de todos los agentes convocados
  // Sin esto, el último en terminar sobreescribiría a los anteriores
  respuestasAgentes: new ReducedValue(
    z.array(RespuestaAgenteSchema).default(() => []),
    {
      inputSchema: z.array(RespuestaAgenteSchema),
      reducer: (existing, incoming) => existing.concat(incoming),
    }
  ),

  resumenFinal: z.string().default(""),
});

// Worker states — solo los campos de INPUT que cada agente necesita
// ⭐ NO incluir respuestasAgentes acá — si lo repetís con ReducedValue
//    LangGraph tira: "Channel already exists with a different type"
export const WorkerAfiliacionesSchema = new StateSchema({
  dni: z.string(),
  nombre: z.string(),
});

export const WorkerAutorizacionesSchema = new StateSchema({
  dni: z.string(),
  practicaSolicitada: z.string(),
  medicoDerivante: z.string(),
});

export type SaludState = typeof SaludStateSchema.State;
export type WorkerAfiliacionesState = typeof WorkerAfiliacionesSchema.State;
export type WorkerAutorizacionesState = typeof WorkerAutorizacionesSchema.State;
```

### `src/agents/salud/prompt.ts`

```typescript
export const SALUD_SYSTEM = `Sos el orquestador de un sistema de salud.
Según la consulta del paciente, decidís a qué área derivar:
- "afiliaciones": consultas sobre estado de afiliación, plan, cobertura.
- "autorizaciones": solicitudes de prácticas médicas, estudios, cirugías.
Podés derivar a uno o ambos. Si derivás a autorizaciones, extraé la práctica y el médico derivante.`;

export const saludPrompt = (dni: string, nombre: string, consulta: string) => [
  { role: "system" as const, content: SALUD_SYSTEM },
  {
    role: "user" as const,
    content: `Paciente: ${nombre} (DNI: ${dni})\nConsulta: ${consulta}`,
  },
];
```

### `src/agents/salud/graph.ts`

```typescript
import "dotenv/config";
import { StateGraph, Send } from "@langchain/langgraph";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";

import { afiliacionesGraph } from "../afiliaciones/graph";
import { autorizacionesGraph } from "../autorizaciones/graph";

import {
  SaludStateSchema,
  WorkerAfiliacionesSchema,
  WorkerAutorizacionesSchema,
  type SaludState,
  type WorkerAfiliacionesState,
  type WorkerAutorizacionesState,
} from "./state";
import { saludPrompt } from "./prompt";

const llm = new ChatOpenAI({ model: "gpt-4o-mini", temperature: 0 });

const derivacionSchema = z.object({
  derivaciones: z.array(
    z.object({ agente: z.enum(["afiliaciones", "autorizaciones"]) })
  ),
  practicaSolicitada: z.string().optional(),
  medicoDerivante: z.string().optional(),
});
const plannerLLM = llm.withStructuredOutput(derivacionSchema);

// ─── Nodo 1: Orquestador ──────────────────────────────────────────────────────
async function saludOrquestador(state: SaludState) {
  console.log(`\n🏥 Orquestador recibió consulta de ${state.nombre}: "${state.consulta}"`);

  const result = await plannerLLM.invoke(
    saludPrompt(state.dni, state.nombre, state.consulta)
  );

  console.log(`📋 Derivaciones: ${result.derivaciones.map(d => d.agente).join(", ")}`);

  return {
    derivaciones: result.derivaciones,
    practicaSolicitada: result.practicaSolicitada ?? "",
    medicoDerivante: result.medicoDerivante ?? "",
  };
}

// ─── Nodo 2a: Worker Afiliaciones ─────────────────────────────────────────────
async function workerAfiliaciones(state: WorkerAfiliacionesState) {
  console.log(`  🪪  Agente Afiliaciones procesando DNI: ${state.dni}`);

  const result = await afiliacionesGraph.invoke({
    dni: state.dni,
    nombre: state.nombre,
  });

  return {
    respuestasAgentes: [{
      agente: "afiliaciones",
      resultado: {
        estadoAfiliacion: result.estadoAfiliacion,
        planActual: result.planActual,
      },
    }],
  };
}

// ─── Nodo 2b: Worker Autorizaciones ───────────────────────────────────────────
async function workerAutorizaciones(state: WorkerAutorizacionesState) {
  console.log(`  📋 Agente Autorizaciones procesando práctica: ${state.practicaSolicitada}`);

  const result = await autorizacionesGraph.invoke({
    dni: state.dni,
    practicaSolicitada: state.practicaSolicitada,
    medicoDerivante: state.medicoDerivante,
  });

  return {
    respuestasAgentes: [{
      agente: "autorizaciones",
      resultado: {
        estadoAutorizacion: result.estadoAutorizacion,
        codigoAprobacion: result.codigoAprobacion,
      },
    }],
  };
}

// ─── Nodo 3: Sintetizador ─────────────────────────────────────────────────────
async function sintetizador(state: SaludState) {
  console.log(`\n📄 Sintetizando ${state.respuestasAgentes.length} respuesta(s)...`);

  const resumen = state.respuestasAgentes
    .map(r => `**${r.agente.toUpperCase()}**: ${JSON.stringify(r.resultado, null, 2)}`)
    .join("\n\n");

  return { resumenFinal: resumen };
}

// ─── Edge condicional ─────────────────────────────────────────────────────────
// ⭐ Clave: cada derivación hace Send() a un NODO DISTINTO con un ESTADO DISTINTO
function lanzarWorkers(state: SaludState) {
  return state.derivaciones.map((derivacion) => {
    if (derivacion.agente === "afiliaciones") {
      return new Send("workerAfiliaciones", {
        dni: state.dni,
        nombre: state.nombre,
      });
    } else {
      return new Send("workerAutorizaciones", {
        dni: state.dni,
        practicaSolicitada: state.practicaSolicitada,
        medicoDerivante: state.medicoDerivante,
      });
    }
  });
}

// ─── Construcción del grafo ───────────────────────────────────────────────────
export const saludGraph = new StateGraph(SaludStateSchema)
  .addNode("saludOrquestador", saludOrquestador)
  // ⭐ Cada worker tiene su propio input schema — sin conflicto de canales
  .addNode("workerAfiliaciones", workerAfiliaciones, { input: WorkerAfiliacionesSchema })
  .addNode("workerAutorizaciones", workerAutorizaciones, { input: WorkerAutorizacionesSchema })
  .addNode("sintetizador", sintetizador)
  .addEdge("__start__", "saludOrquestador")
  .addConditionalEdges("saludOrquestador", lanzarWorkers, [
    "workerAfiliaciones",
    "workerAutorizaciones",
  ])
  .addEdge("workerAfiliaciones", "sintetizador")
  .addEdge("workerAutorizaciones", "sintetizador")
  .addEdge("sintetizador", "__end__")
  .compile();

if (import.meta.main) {
  // Caso 1: solo afiliaciones
  const r1 = await saludGraph.invoke({
    dni: "12345678",
    nombre: "Juan Pérez",
    consulta: "Quiero saber si mi afiliación está activa y qué plan tengo",
  });
  console.log("\n📋 Resultado caso 1:\n", r1.resumenFinal);

  // Caso 2: solo autorizaciones
  const r2 = await saludGraph.invoke({
    dni: "12345678",
    nombre: "Juan Pérez",
    consulta: "Necesito autorización para una resonancia magnética, me deriva el Dr. García",
  });
  console.log("\n📋 Resultado caso 2:\n", r2.resumenFinal);

  // Caso 3: ambos agentes
  const r3 = await saludGraph.invoke({
    dni: "12345678",
    nombre: "Juan Pérez",
    consulta: "Necesito verificar mi afiliación y también autorizar una cirugía de menisco con el Dr. López",
  });
  console.log("\n📋 Resultado caso 3:\n", r3.resumenFinal);
}
```

---

## Reglas que siempre aplican

### 1. El reducer vive solo en el estado del padre

```
SaludStateSchema                    WorkerAfiliacionesSchema
┌──────────────────────────┐        ┌──────────────────────┐
│ respuestasAgentes        │        │ dni          ← input  │
│ (ReducedValue) ◄─────────┼────────┤ nombre       ← input  │
│                          │        │                       │
│                          │        │ return {              │
│                          │        │   respuestasAgentes:[]│ ← escribe por nombre
└──────────────────────────┘        └──────────────────────┘
```

Si ponés `respuestasAgentes` con `ReducedValue` en el `WorkerSchema` también, LangGraph tira:
```
error: Channel "respuestasAgentes" already exists with a different type.
```

### 2. El WorkerState solo declara el INPUT

El worker **recibe** `{ dni, nombre }` y **devuelve** `{ respuestasAgentes: [...] }`.
No necesita declarar `respuestasAgentes` en su schema para poder escribir en ese canal del padre.

### 3. El Send() construye el estado inicial del worker

```typescript
// Vos controlás exactamente qué campos le pasás a cada worker
new Send("workerAfiliaciones", {
  dni: state.dni,
  nombre: state.nombre,
  // no le mandás practicaSolicitada porque no lo necesita
})
```

### 4. Para agregar un nuevo agente (ej: "reintegros")

```typescript
// 1. Crear src/agents/reintegros/ con su state, prompt y graph
// 2. En salud/state.ts: agregar WorkerReintegrosSchema y "reintegros" al enum
// 3. En salud/graph.ts:
import { reintegrosGraph } from "../reintegros/graph";

async function workerReintegros(state: WorkerReintegrosState) {
  const result = await reintegrosGraph.invoke({ ... });
  return { respuestasAgentes: [{ agente: "reintegros", resultado: result }] };
}

// 4. Agregar al grafo:
.addNode("workerReintegros", workerReintegros, { input: WorkerReintegrosSchema })
.addEdge("workerReintegros", "sintetizador")

// 5. En lanzarWorkers(), agregar el caso:
if (derivacion.agente === "reintegros") {
  return new Send("workerReintegros", { ... });
}
```

El sintetizador no cambia nada. El reducer se encarga solo.

---

## Comparación: worker homogéneo vs heterogéneo

| | Colegio (homogéneo) | Salud (heterogéneo) |
|---|---|---|
| **Workers** | Todos hacen lo mismo | Cada uno hace algo distinto |
| **Input** | Todos reciben `pregunta` | Cada uno recibe campos propios |
| **Nodo worker** | Uno solo con `if/else` | Uno por agente |
| **WorkerSchema** | Uno solo | Uno por agente |
| **Send()** | Siempre al mismo nodo | Al nodo correspondiente |
| **Escalar** | Agregar caso al `if/else` | Agregar nodo + schema + caso en `Send()` |