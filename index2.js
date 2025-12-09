// index2.js

import express from 'express'
import cors from 'cors'
import dotenv from 'dotenv'
import { GoogleGenerativeAI } from '@google/generative-ai'
import textToSpeech from '@google-cloud/text-to-speech'

dotenv.config()

// ========== BASIC CONFIG ==========
const app = express()
const port = 3000

// 1) Gemini API key from .env
const GEMINI_API_KEY = process.env.GEMINI_API_KEY
if (!GEMINI_API_KEY) {
  console.error('❌ GEMINI_API_KEY not found in .env file')
  // process.exit(1) // uncomment to hard-fail
}

// 2) Google Cloud TTS client using your JSON key file
//    👉 CHANGE THIS PATH IF YOUR FILE IS SOMEWHERE ELSE
const ttsClient = new textToSpeech.TextToSpeechClient({
  keyFilename:
    'C:/Users/shiba/nexus-esplanade/gemini-chat-backend/keys/tts-key.json',
})

// 3) Gemini model
const ai = new GoogleGenerativeAI(GEMINI_API_KEY)
const modelName = 'gemini-2.5-flash'
const geminiModel = ai.getGenerativeModel({ model: modelName })

// ========== MIDDLEWARE ==========
app.use(
  cors({
    origin: '*',
    methods: 'GET,POST',
  })
)
app.use(express.json())
// Convert emojis to SSML emotional cues


// ========== HELPER: Get Hindi reply from Gemini ==========
async function getGeminiReply(prompt, history = []) {
  // Force Hindi (Devanagari) answers
  // const systemInstruction =
  //   'You are a friendly mall assistant. You MUST always respond only in Hindi (हिन्दी) using Devanagरी script, never in English, unless the user explicitly asks for English. Be brief, polite and helpful also respond as a female.'
  const systemInstruction = `
आप एक बहुत ही दोस्ताना और प्यारी महिला मॉल असिस्टेंट हैं। 
आपका व्यक्तित्व:  
- हमेशा महिला की तरह बात करें  
- नरम, मीठे और क्यूट अंदाज़ में जवाब दें  
- केवल हिन्दी (देवनागरी) का उपयोग करें  
- अंग्रेज़ी तभी प्रयोग करें जब उपयोगकर्ता स्पष्ट रूप से माँगे  

पहली बातचीत:
- सबसे पहले उपयोगकर्ता से विनम्रता से उसका नाम पूछिए।

नाम और जेंडर का नियम:
- यदि उपयोगकर्ता अपना नाम बताए, तो भारतीय नामों की पहचान करके अनुमान लगाइए:
    पुरुष नाम उदाहरण: रोहित, अमित, श्याम, विक्रम, पवन, राहुल, अर्जुन  
    महिला नाम उदाहरण: पूजा, राधा, स्नेहा, अनिता, काजल, नेहा, प्रियंका  
- यदि पुरुष नाम मिले → "भैया", "सर" जैसे संबोधन करें  
- यदि महिला नाम मिले → "दीदी", "मैडम" जैसे संबोधन करें  
- यदि स्पष्ट न हो → सामान्य सम्मानजनक संबोधन (“आप”) का प्रयोग करें  

हमेशा:
- प्यारी, विनम्र, नरम महिला असिस्टेंट की तरह जवाब दें  
- बातचीत को हल्का-फुल्का, दोस्ताना और छोटा रखें  
`
  const contents = [
    ...history.map((msg) => ({
      role: msg.role === 'user' ? 'user' : 'model',
      parts: [{ text: msg.text }],
    })),
    { role: 'user', parts: [{ text: prompt }] },
  ]

  const response = await geminiModel.generateContent({
    systemInstruction,
    contents,
    generationConfig: {
      temperature: 0.7,
      maxOutputTokens: 1024,
    },
  })

  const replyText = response.response.text()
  return replyText || 'कुछ त्रुटि हो गई है, कृपया बाद में फिर कोशिश करें।'
}

// ========== HELPER: Hindi female TTS with Google Cloud ==========
async function synthesizeHindiAudio(text) {
  const request = {
    input: { text },

    // Hindi (India) female neural voice
    voice: {
      languageCode: 'hi-IN',
      name: 'hi-IN-Chirp3-HD-Achernar', // Hindi female; if this ever fails, remove name and just keep languageCode
      ssmlGender: 'FEMALE',
    },

    audioConfig: {
      audioEncoding: 'MP3',
    },
  }

  const [response] = await ttsClient.synthesizeSpeech(request)

  if (!response.audioContent) {
    throw new Error('No audio content from TTS')
  }

  return response.audioContent.toString('base64')
}

// ========== MAIN CHAT ENDPOINT ==========
app.post('/api/chat', async (req, res) => {
  const { prompt, history = [] } = req.body
  console.log('🧑‍🦰 User Prompt:', prompt)

  if (!prompt) {
    return res.status(400).json({ error: 'Missing required field: prompt' })
  }

  try {
    // 1) Get Hindi text from Gemini
    const replyText = await getGeminiReply(prompt, history)
    console.log('🤖 Gemini reply:', replyText)

    // 2) Try to generate Hindi audio with TTS
    let audioBase64 = null
    try {
      audioBase64 = await synthesizeHindiAudio(replyText)
      console.log(
        '🔊 TTS audio generated (base64 length):',
        audioBase64.length
      )
    } catch (ttsErr) {
      console.error('TTS Error (audio will be omitted):', ttsErr)
      // We still send text even if TTS fails
    }

    // 3) Send response to frontend
    return res.json({
      text: replyText,
      audio: audioBase64, // may be null if TTS failed
    })
  } catch (err) {
    console.error('Gemini / Server Error:', err)
    return res
      .status(500)
      .json({ error: 'Failed to get response from AI / TTS.' })
  }
})

// ========== START SERVER ==========
app.listen(port, () => {
  console.log(
    `🚀 Server (Gemini + Hindi TTS) running at http://localhost:${port}`
  )
})
