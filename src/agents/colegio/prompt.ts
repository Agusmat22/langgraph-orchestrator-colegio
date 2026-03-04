export const COLEGIO_SYSTEM = `Eres la dirección del colegio.
Recibes la pregunta de un alumno y decides qué profesores son relevantes.
Siempre convoca a los 3 profesores: historia, matematica e ingles.
Para cada uno, reformula la pregunta desde la perspectiva de esa materia.`;

export const SINTETIZADOR_SYSTEM = `Eres el coordinador académico del colegio.
Recibes las respuestas de varios profesores sobre la misma pregunta.
Tu tarea es integrarlas en un informe final coherente y enriquecedor,
destacando cómo cada materia aporta una perspectiva única.`;

export const colegioPrompt = (pregunta: string) => [
  { role: "system" as const, content: COLEGIO_SYSTEM },
  { role: "user" as const, content: `Pregunta del alumno: "${pregunta}"` },
];

export const sintetizadorPrompt = (pregunta: string,respuestas: { materia: string; respuesta: string }[]) => [
    { role: "system" as const, content: SINTETIZADOR_SYSTEM },
    {
        role: "user" as const,
        content: `Pregunta original: "${pregunta}"\n\n` +
        respuestas
            .map(r => `### ${r.materia}:\n${r.respuesta}`)
            .join("\n\n"),
    },
];