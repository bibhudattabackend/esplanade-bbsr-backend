// server.js

import { GoogleGenerativeAI } from "@google/generative-ai"
import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'

// Load environment variables from .env file
dotenv.config()

// --- Configuration ---
const app = express()
const port = 3000
const API_KEY = process.env.GEMINI_API_KEY // Recommended to use environment variable
// const API_KEY = 'AIzaSyDjSAV1V1cigpTTijnhk5TRoVg_QjZ3UC8' // Use this if you are still hardcoding

if (!API_KEY) {
  console.error("GEMINI_API_KEY not found in .env file.")
  // process.exit(1)
}


const ai = new GoogleGenerativeAI(API_KEY)
const modelName = "gemini-2.5-flash"
const geminiModel = ai.getGenerativeModel({ model: modelName })


// --- Middleware ---
app.use(cors({
  origin: '*',
  methods: 'GET,POST',
}))
app.use(express.json()) // Allows the server to read JSON bodies from POST requests

// --- The Core API Endpoint ---
app.post('/api/chat', async (req, res) => {
  const { prompt, history = [] } = req.body
  console.log('User Prompt:', prompt)

  if (!prompt) {
    return res.status(400).json({ error: 'Missing required field: prompt' })
  }

  try {
    // 2. Define the System Instruction (Now moved to be a top-level parameter)
    // const systemInstruction = "You are a friendly, helpful, and concise AI assistant for a mall. You must respond **exclusively in the Odia (ଓଡ଼ିଆ) language** unless the user explicitly switches the language. Translate the user's request if necessary, and provide your helpful response in Odia."
    const systemInstruction = "You are a friendly, helpful, and concise AI assistant for a mall. You must respond **exclusively in the hindi language** unless the user explicitly switches the language. Translate the user's request if necessary, and provide your helpful response in hindi."

    // 3. Prepare the conversation history (contents)
    const contents = [
      ...history.map(msg => ({
        role: msg.role === 'user' ? 'user' : 'model',
        parts: [{ text: msg.text }]
      })),
      { role: 'user', parts: [{ text: prompt }] }
    ]

    // 4. Call the Gemini API securely
    const response = await geminiModel.generateContent({
      // --- FIX IS HERE: systemInstruction is now a top-level field ---
      systemInstruction: systemInstruction,
      contents: contents,

      // generationConfig now ONLY holds the model tuning parameters (temperature, tokens)
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1024,
      }
    })
    console.log('responseeeeeeeeeeeeee', response.response.text())
    // 5. Send the AI's response text back to the frontend
    res.json({ text: response.response.text() })
  } catch (error) {
    console.error('Gemini API Error:', error)
    res.status(500).json({ error: 'Failed to get response from AI. Check server logs for API details.' })
  }
})

// --- Server Startup ---
app.listen(port, () => {
  console.log(`🚀 Node.js Gemini Assistant server running at http://localhost:${port}`)
})