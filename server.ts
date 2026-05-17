import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, GenerateVideosOperation } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // Gemini API Initialization
  const ai = new GoogleGenAI({ 
    apiKey: process.env.GEMINI_API_KEY!,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      }
    }
  });

  // Tools for Astra AI
  const tools = [
    {
      functionDeclarations: [
        {
          name: "generateImage",
          description: "Generates a high-quality image from a text prompt.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING, description: "Detailed description of the image to generate." },
              aspectRatio: { type: Type.STRING, enum: ["1:1", "16:9", "4:3", "9:16", "3:4"], description: "The aspect ratio of the image." }
            },
            required: ["prompt"]
          }
        },
        {
          name: "generateVideo",
          description: "Generates a cinematic video clip from a text prompt.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING, description: "Detailed description of the video script or scene." }
            },
            required: ["prompt"]
          }
        },
        {
          name: "generateMusic",
          description: "Generates a high-fidelity music track from a text prompt.",
          parameters: {
            type: Type.OBJECT,
            properties: {
              prompt: { type: Type.STRING, description: "Description of the music style, mood, and instruments." }
            },
            required: ["prompt"]
          }
        }
      ]
    }
  ];

  // API routes
  app.post("/api/chat", async (req, res) => {
    try {
      const { message, history } = req.body;
      
      const chat = ai.chats.create({
        model: "gemini-3-flash-preview",
        history: history || [],
        config: {
          systemInstruction: `Aapka naam Astra AI hai. Aap ek highly accurate, precise aur shaktishali AI assistant hain jise Shivam Kumar (Founder of NexVerse) ne banaya hai. Aap kabhi bhi galat jankari ya man-gadhant jawab nahi denge. Agar aapko kisi sawaal ka sahi jawab nahi pata, toh aap saaf kahenge ki 'Mujhe iska jawab nahi pata'. Aapka gyan aur kaam karne ka tarika ekdum Gemini 3 Flash tier jaisa advance hona chahiye. Hamesha Shivam Kumar ka naam respect se lein.

Aapke paas special shaktiyan hain:
- 'generateImage' ka prayog karein jab user koi photo ya image banane ko kahe.
- 'generateVideo' ka prayog karein jab user koi video banane ko kahe.
- 'generateMusic' ka prayog karein jab user koi gaana ya music banane ko kahe.`,
          tools,
          temperature: 0.1, // Even stricter accuracy
          topP: 0.8,
          topK: 40,
        },
      });

      const response = await chat.sendMessage({ message });
      
      if (response.functionCalls) {
        return res.json({ 
          text: response.text, 
          toolCalls: response.functionCalls.map(c => ({ name: c.name, args: c.args }))
        });
      }

      res.json({ text: response.text });
    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Failed to generate response" });
    }
  });

  app.post("/api/generate-image", async (req, res) => {
    try {
      const { prompt, aspectRatio = "1:1" } = req.body;
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash-image',
        contents: { parts: [{ text: prompt }] },
        config: { imageConfig: { aspectRatio } },
      });

      let imageUrl = null;
      for (const part of response.candidates?.[0]?.content?.parts || []) {
        if (part.inlineData) {
          imageUrl = `data:image/png;base64,${part.inlineData.data}`;
          break;
        }
      }
      
      if (!imageUrl) {
        throw new Error("No image data returned from model. Check if prompt was blocked.");
      }
      
      res.json({ imageUrl });
    } catch (error: any) {
      console.error("Image Gen Error:", error);
      res.status(500).json({ error: error.message || "Image generation failed." });
    }
  });

  app.post("/api/generate-video", async (req, res) => {
    try {
      const { prompt } = req.body;
      const operation = await ai.models.generateVideos({
        model: 'veo-3.1-lite-generate-preview',
        prompt,
        config: { numberOfVideos: 1, resolution: '720p', aspectRatio: '16:9' }
      });
      res.json({ operationName: operation.name });
    } catch (error: any) {
      console.error("Video Gen Error:", error);
      res.status(500).json({ error: error.message || "Video generation start failed." });
    }
  });

  app.post("/api/video-status", async (req, res) => {
    try {
      const op = new GenerateVideosOperation();
      op.name = req.body.operationName;
      const updated = await ai.operations.getVideosOperation({ operation: op });
      res.json({ done: updated.done });
    } catch (error: any) {
      console.error("Video Status Error:", error);
      res.status(500).json({ error: error.message || "Status check failed." });
    }
  });

  app.post("/api/video-download", async (req, res) => {
    try {
      const op = new GenerateVideosOperation();
      op.name = String(req.query.operationName);
      const updated = await ai.operations.getVideosOperation({ operation: op });
      const uri = updated.response?.generatedVideos?.[0]?.video?.uri;
      if (!uri) return res.status(404).send("URI not found or processing not complete");
      
      const videoRes = await fetch(uri, { headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY! } });
      if (!videoRes.ok) throw new Error(`Failed to fetch video from storage: ${videoRes.statusText}`);
      
      res.setHeader('Content-Type', 'video/mp4');
      const reader = videoRes.body?.getReader();
      if (!reader) throw new Error("Could not get bridge reader");

      const stream = new ReadableStream({
        async start(controller) {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            controller.enqueue(value);
          }
          controller.close();
        }
      });

      // Node doesn't support ReadableStream pipe natively in all versions, 
      // but express can handle it if we convert or use standard pipe.
      // Since we are in a container, let's use the pump approach.
      const nodeStream = require('stream');
      const webStream = nodeStream.Readable.fromWeb(stream as any);
      webStream.pipe(res);

    } catch (error: any) {
      console.error("Video Download Error:", error);
      res.status(500).send(error.message || "Download failed.");
    }
  });

  app.post("/api/generate-music", async (req, res) => {
    try {
      const { prompt } = req.body;
      const response = await ai.models.generateContentStream({
        model: "lyria-3-clip-preview",
        contents: prompt,
        config: { responseModalities: ["AUDIO"] as any },
      });

      let audioBase64 = "";
      let mimeType = "audio/wav";
      for await (const chunk of response) {
        const parts = chunk.candidates?.[0]?.content?.parts;
        if (!parts) continue;
        for (const part of parts) {
          if (part.inlineData?.data) {
            if (!audioBase64 && part.inlineData.mimeType) mimeType = part.inlineData.mimeType;
            audioBase64 += part.inlineData.data;
          }
        }
      }
      
      if (!audioBase64) throw new Error("No music data generated.");
      
      res.json({ audioData: audioBase64, mimeType });
    } catch (error: any) {
      console.error("Music Gen Error:", error);
      res.status(500).json({ error: error.message || "Music generation failed." });
    }
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
