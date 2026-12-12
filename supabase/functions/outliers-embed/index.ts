const model = new Supabase.ai.Session("gte-small");

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }

  const expectedSecret = Deno.env.get("OUTLIERS_EMBED_SECRET");
  if (expectedSecret) {
    const provided = req.headers.get("x-embed-secret");
    if (!provided || provided !== expectedSecret) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      });
    }
  }

  try {
    const body = await req.json();
    const inputs: string[] = Array.isArray(body.inputs)
      ? body.inputs
      : typeof body.input === "string"
        ? [body.input]
        : [];

    if (inputs.length === 0 || inputs.length > 8) {
      return new Response(JSON.stringify({ error: "Provide between 1 and 8 input strings per call" }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      });
    }

    const embeddings: number[][] = [];
    for (const raw of inputs) {
      const cleaned = String(raw ?? "").trim().slice(0, 2000);
      const vec = await model.run(cleaned || " ", { mean_pool: true, normalize: true });
      embeddings.push(Array.from(vec as Float32Array));
    }

    return new Response(JSON.stringify({ embeddings, dimensions: embeddings[0]?.length ?? 384 }), {
      headers: { "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : String(err) }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
});
