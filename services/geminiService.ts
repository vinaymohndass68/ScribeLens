
import { GoogleGenAI, Type } from "@google/genai";
import { OcrResult } from "../types";

export async function performOcr(base64Image: string): Promise<OcrResult> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: 'image/jpeg',
              data: base64Image,
            },
          },
          {
            text: "Identify all content in this image. 1. Transcribe text exactly. 2. Preserve the structural layout: use Markdown tables for any tables found, and Markdown headers/lists for hierarchy. 3. If there are sketches, diagrams, or images, describe them in square brackets like [Diagram: description]. 4. Detect the language (e.g. Maithili, Hindi, Tamil, Persian, English). Output the transcription, language, and confidence strictly as JSON.",
          },
        ],
      },
      config: {
        systemInstruction: "You are a professional layout-preserving OCR engine. You specialize in handwriting recognition for various scripts (Devanagari, Tamil, Arabic/Persian, Latin). You convert handwritten tables into clean Markdown tables and describe visual diagrams. You always respond with a valid JSON object. Do not include markdown code blocks around the JSON itself.",
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            text: { type: Type.STRING, description: "The transcribed content in Markdown format, preserving tables and describing images." },
            language: { type: Type.STRING, description: "Detected language name." },
            confidence: { type: Type.STRING, description: "Confidence: High, Medium, or Low." },
          },
          required: ["text", "language", "confidence"]
        }
      },
    });

    if (!response.candidates || response.candidates.length === 0) {
      throw new Error("AI returned zero candidates. Image may be unclear.");
    }

    let rawJson = "";
    const candidate = response.candidates[0];

    if (response.text) {
      rawJson = response.text;
    } else if (candidate.content?.parts) {
      rawJson = candidate.content.parts.map(p => p.text || "").join("").trim();
    }

    if (!rawJson) {
      throw new Error(`Empty response from AI. Finish Reason: ${candidate.finishReason}`);
    }

    try {
      const result = JSON.parse(rawJson);
      return {
        text: result.text || '',
        language: result.language || 'Unknown',
        confidence: result.confidence || 'Unknown'
      };
    } catch (parseError) {
      console.error("JSON Parse Error:", rawJson);
      throw new Error("AI response parsing failed. Please try again.");
    }
  } catch (error: any) {
    console.error("OCR Service Error:", error);
    throw error;
  }
}

export async function translateText(text: string, targetLanguage: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Translate this Markdown text to ${targetLanguage}. Preserve all Markdown syntax (tables, bold, etc.):\n\n${text}`,
      config: { systemInstruction: `You are an expert translator into ${targetLanguage}.` }
    });
    return response.text || text;
  } catch (error) {
    console.error("Translation Error:", error);
    throw error;
  }
}

export async function proofreadText(text: string): Promise<string> {
  const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-3-flash-preview',
      contents: `Proofread this Markdown text for clarity. Preserve all tables and structural formatting. Return only the corrected Markdown:\n\n${text}`,
      config: { systemInstruction: "You are a professional editor." }
    });
    return response.text || text;
  } catch (error) {
    console.error("Proofreading Error:", error);
    throw error;
  }
}
