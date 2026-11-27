// Local adapter for upstream PDF.js 6.2.108 legacy. No prototype or global changes.
// ReadableStream.getReader() works on WebKit versions without async iteration.
export async function* facteaReadStream(stream) {
  const reader = stream.getReader();
  let finished = false;
  try {
    while (true) {
      let chunk;
      try { chunk = await reader.read(); }
      catch (error) { finished = true; throw error; }
      if (chunk.done) { finished = true; return; }
      yield chunk.value;
    }
  } finally {
    try { if (!finished) await reader.cancel(); }
    finally { reader.releaseLock(); }
  }
}
