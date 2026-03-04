import { Annotation, StateSchema } from "@langchain/langgraph";
import z from "zod";


export const StateHistoria = new StateSchema({
    pregunta: z.string(),
    respuesta: z.string()
})

export type StateHistoriaType = typeof StateHistoria.State;