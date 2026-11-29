// Modelo falso compatible con OpenAI, solo para pruebas automáticas.
const http = require("http");
const reply =
  "¡Hola! Soy un **modelo de prueba**.\n\nPuedo mostrar:\n\n- listas\n- `código en línea`\n\n```js\nconsole.log('hola');\n```\n\nListo.";
http
  .createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      if (req.url.endsWith("/models")) {
        res.end(JSON.stringify({ data: [{ id: "mock-1", object: "model" }] }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      const words = reply.match(/\S+\s*|\s+/g);
      let i = 0;
      const send = (o) => res.write("data: " + JSON.stringify(o) + "\n\n");
      const t = setInterval(() => {
        if (i < words.length) {
          send({ id: "c1", object: "chat.completion.chunk", created: 1, model: "mock-1",
            choices: [{ index: 0, delta: { role: "assistant", content: words[i++] }, finish_reason: null }] });
        } else {
          clearInterval(t);
          send({ id: "c1", object: "chat.completion.chunk", created: 1, model: "mock-1",
            choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
            usage: { prompt_tokens: 10, completion_tokens: 20, total_tokens: 30 } });
          res.write("data: [DONE]\n\n");
          res.end();
        }
      }, 60);
    });
  })
  .listen(5555, "127.0.0.1", () => console.log("modelo de prueba en 5555"));
