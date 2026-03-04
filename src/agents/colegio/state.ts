
// ─── src/agents/colegio/state.ts ─────────────────────────────────────────────

import { StateSchema, ReducedValue } from "@langchain/langgraph";
import { z } from "zod";

export const RespuestaProfeSchema = z.object({
  materia: z.string(),
  respuesta: z.string(),
});

export const AsignacionProfeSchema = z.object({
  materia: z.enum(["historia", "matematica", "ingles"]),
  pregunta: z.string(),
});
/*
export type RespuestaProfe = z.infer<typeof RespuestaProfeSchema>;
export type AsignacionProfe = z.infer<typeof AsignacionProfeSchema>;
*/
// Estado GLOBAL del colegio — tiene el reducer
export const ColegioStateSchema = new StateSchema({
  preguntaAlumno: z.string(),
  asignaciones: z.array(AsignacionProfeSchema).default(() => []),
  respuestasProfes: new ReducedValue(
    z.array(RespuestaProfeSchema).default(() => []),
    {
      inputSchema: z.array(RespuestaProfeSchema),
      reducer: (existing, incoming) => existing.concat(incoming),
    }
  ),
  informeFinal: z.string().default(""),
});

// ⭐ Estado del WORKER — solo recibe su asignación, NO repite respuestasProfes
// El worker escribe respuestasProfes de vuelta al grafo padre directamente.
// Si lo repetís acá con otro tipo, LangGraph tira "channel already exists".
export const WorkerColegioStateSchema = new StateSchema({
  asignacion: AsignacionProfeSchema,
});

export type ColegioState = typeof ColegioStateSchema.State;
export type WorkerColegioState = typeof WorkerColegioStateSchema.State;