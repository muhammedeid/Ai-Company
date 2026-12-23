# Your own models

The Office can use a model that runs on its own host, such as DeepSeek through Ollama.
It needs no key, and with a downloaded model the text does not leave the host.

## Add one

1. Install [Ollama](https://ollama.com) on the Office host and download a model, for example
   `ollama pull deepseek-r1:8b`. LM Studio and other servers with an OpenAI-compatible API
   on the same host also work.
2. Open Settings, then Your own models. Choose the program and press Find models.
3. Add the model and press Try it. This sends one short made-up request.

The model then appears in task rooms, in batches and in the mandate form.

## What the orchestrator gives it

In a mandate the owner may pick one local model for ordinary documents and tests. A
developer's work, every task of a project whose brief is sensitive, and reviews stay with the connected providers. If the model is offline or its
reply is unusable, the work moves to Claude and counts as another request.

## Limits

- Only `127.0.0.1` is allowed. Remote addresses and services that need a key, such as the
  DeepSeek API, are not supported. They cost money and send project text to a third party,
  so they need a separate owner decision.
- Ollama can also list models that run on its own cloud. The Office labels them, because
  project text then leaves the host.
- A model must fit in memory. With 16 GB of RAM, expect models of about 8B parameters. They
  are slow without a graphics card and weak at code.
- Ollama refuses a request that does not fit the model's context. Other servers may cut it
  without an error. The Office rejects the reply when the server reports far fewer tokens than
  it was sent, or reports none for a long request. A cut can still go unnoticed, so set a
  context of at least 16,000 tokens there, or use Ollama.
- The list is stored in `office/memory/private/local-models.json` on the host.

## Verified

Checked with Ollama 0.40.25 and a tiny test model: finding, adding, trying and using it in a
mandate. Not verified with a real DeepSeek model, LM Studio or on Windows.
