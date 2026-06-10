import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";
import { GoogleGenAI, Type, Schema } from "@google/genai";
import dotenv from "dotenv";

dotenv.config();

class SimpleLRU<K, V> {
  private capacity: number;
  private cache: Map<K, V>;

  constructor(capacity: number) {
    this.capacity = capacity;
    this.cache = new Map();
  }

  get(key: K): V | undefined {
    if (!this.cache.has(key)) return undefined;
    const val = this.cache.get(key)!;
    this.cache.delete(key);
    this.cache.set(key, val);
    return val;
  }

  put(key: K, value: V) {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.capacity) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) this.cache.delete(firstKey);
    }
    this.cache.set(key, value);
  }
}

const iconCache = new SimpleLRU<string, any>(100);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // API Route for Gemini
  app.post("/api/generate-icon", async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        throw new Error("GEMINI_API_KEY is not set");
      }

      const { appName, appDescription } = req.body;
      
      const cacheKey = `${appName}-${appDescription}`;
      const cached = iconCache.get(cacheKey);
      if (cached) {
         return res.json(cached);
      }
      
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      
      const responseSchema: Schema = {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          name: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['Social', 'Communication', 'Media', 'System', 'Gaming', 'Productivity', 'Utilities', 'Reading']
          },
          baseColor: { type: Type.STRING },
          secondaryColor: { type: Type.STRING },
          material: {
            type: Type.STRING,
            enum: ['MatteMetal', 'PolishedGlass', 'OrganicLiquid', 'CosmicPlasma', 'AncientStone', 'TextileFabric']
          },
          wearAndTear: {
            type: Type.ARRAY,
            items: {
              type: Type.STRING,
              enum: ['scratches', 'cracks', 'oxidation', 'tears', 'glow-lines']
            }
          },
          iconName: { type: Type.STRING, description: "A Lucide icon name, e.g. Mail, ShoppingCart, User" },
          breathingSpeed: { type: Type.NUMBER },
          description: { type: Type.STRING }
        },
        required: ["id", "name", "category", "baseColor", "secondaryColor", "material", "wearAndTear", "iconName", "breathingSpeed", "description"]
      };

      const response = await ai.models.generateContent({
        model: "gemini-2.5-flash",
        contents: `Analyze the app name "${appName}" and its description: "${appDescription || 'No description provided'}".
          First, automatically detect and assign the most appropriate 'category' from the allowed enum list based on its apparent mechanics and purpose.
          Then, generate a beautiful, totally unique Gemileith Icon rendering profile for it. 
          Respond with a JSON object following the schema containing exactly one app profile.`,
          config: {
            responseMimeType: "application/json",
            responseSchema: responseSchema,
            temperature: 0.7,
        }
      });

      if (!response.text) throw new Error("No response from Gemini");

      const generatedApp = JSON.parse(response.text);
      iconCache.put(cacheKey, generatedApp);
      res.json(generatedApp);

    } catch (error: any) {
      console.error("Gemini API Error:", error);
      res.status(500).json({ error: error.message || "Failed to generate icon profile" });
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
