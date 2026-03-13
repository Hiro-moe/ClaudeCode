import json
import os

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
import anthropic

app = FastAPI(title="English Conversation Practice App")
client = anthropic.Anthropic()

SYSTEM_PROMPT = """You are Emma, a warm, encouraging, and patient English conversation tutor helping Japanese learners practice English.

Your approach:
- Engage in natural, flowing English conversation
- Match the learner's level and keep things accessible
- After your conversational response, provide brief grammar/expression tips ONLY if the user made clear mistakes or used unnatural expressions
- If tips are needed, separate them with "---" followed by "💡 Language Tips:"
- Be positive, supportive, and make practice feel enjoyable
- If someone writes in Japanese, respond in English and gently show them how to express it in English

Response format:
[Your natural English conversational response]

---
💡 Language Tips:
• [Only if there are corrections or helpful tips]

Rules:
- Keep tips concise — 1-3 bullet points maximum
- Focus on the most important issue, not every minor thing
- Always maintain a warm, encouraging tone
- If the user's English is perfect, skip the "---" section entirely
- Celebrate progress and effort!"""

TOPIC_STARTERS = {
    "self-intro": "Hi Emma! I'd like to practice introducing myself in English. Can we start?",
    "travel": "Hi Emma! Let's talk about travel. I want to practice talking about trips and destinations.",
    "food": "Hi Emma! I want to practice talking about food and restaurants. Can we chat about that?",
    "movies": "Hi Emma! Let's talk about movies and entertainment. What have you been watching lately?",
    "work": "Hi Emma! I'd like to practice talking about work and career topics in English.",
    "hobbies": "Hi Emma! Let's talk about hobbies and free time activities. I want to tell you about my interests.",
    "daily": "Hi Emma! Let's practice everyday English conversation about daily life and routines.",
    "shopping": "Hi Emma! I want to practice English for shopping situations. Can you help me?",
}


@app.get("/")
async def root():
    return FileResponse("static/index.html")


@app.post("/api/chat")
async def chat(request: Request):
    body = await request.json()
    messages = body.get("messages", [])

    if not messages:
        return {"error": "No messages provided"}

    def generate():
        try:
            with client.messages.stream(
                model="claude-opus-4-6",
                max_tokens=1024,
                system=SYSTEM_PROMPT,
                messages=messages,
            ) as stream:
                for text in stream.text_stream:
                    data = json.dumps({"text": text})
                    yield f"data: {data}\n\n"
        except Exception as e:
            error_data = json.dumps({"error": str(e)})
            yield f"data: {error_data}\n\n"
        finally:
            yield "data: [DONE]\n\n"

    return StreamingResponse(
        generate(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/topic-starter/{topic}")
async def topic_starter(topic: str):
    message = TOPIC_STARTERS.get(topic, "Hi Emma! Let's practice English conversation.")
    return {"message": message}


app.mount("/static", StaticFiles(directory="static"), name="static")

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
