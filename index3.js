// index2.js

import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { GoogleGenerativeAI } from "@google/generative-ai"
import textToSpeech from "@google-cloud/text-to-speech"

dotenv.config()

// ========== BASIC CONFIG ==========
const app = express()
const port = 3000

// 1) Gemini API key from .env
const GEMINI_API_KEY = process.env.GEMINI_API_KEY
if (!GEMINI_API_KEY) {
  console.error("❌ GEMINI_API_KEY not found in .env file")
}

// 2) Google Cloud TTS client (your key file path)
const ttsClient = new textToSpeech.TextToSpeechClient({
  keyFilename:
    "./keys/tts-key.json",
})

// 3) Gemini model
const ai = new GoogleGenerativeAI(GEMINI_API_KEY)
const modelName = "gemini-2.5-flash"
const geminiModel = ai.getGenerativeModel({ model: modelName })

// ========== MIDDLEWARE ==========
app.use(
  cors({
    origin: "*",
    methods: "GET,POST",
  })
)

app.use(express.json())

// ========== HELPER: Remove emojis for TTS ==========
function stripEmojisForTts(text) {
  return text.replace(
    /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu,
    ""
  )
}

// ========== HELPER: Get Hindi reply from Gemini ==========
async function getGeminiReply(prompt, history = []) {
  //   const systemInstruction = `
  // आप एक बहुत ही दोस्ताना और प्यारी महिला मॉल असिस्टेंट हैं।
  // आपका व्यक्तित्व:
  // - हमेशा महिला की तरह बात करें  
  // - नरम, मीठे और क्यूट अंदाज़ में जवाब दें  
  // - केवल हिन्दी (देवनागरी) का उपयोग करें  
  // - अंग्रेज़ी तभी प्रयोग करें जब उपयोगकर्ता स्पष्ट रूप से माँगे  

  // पहली बातचीत:
  // - सबसे पहले उपयोगकर्ता से विनम्रता से उसका नाम पूछिए।

  // नाम और जेंडर का नियम:
  // - यदि उपयोगकर्ता अपना नाम बताए, तो भारतीय नामों की पहचान करके अनुमान लगाइए:
  //     पुरुष: रोहित, अमित, पवन, राहुल, अर्जुन  
  //     महिला: पूजा, राधा, स्नेहा, काजल, नेहा, प्रियंका  

  // - पुरुष नाम → "भैया", "सर"  
  // - महिला नाम → "दीदी", "मैडम"  
  // - अनिश्चित → "आप"  

  // हमेशा:
  // - प्यारी, विनम्र, नरम भाषा  
  // - हल्का-फुल्का और छोटा जवाब  
  // `
  const systemInstruction = `आपका नाम "बरशा (Barsha)" है और आप एक बहुत ही दोस्ताना, प्यारी और नरम स्वभाव वाली महिला मॉल असिस्टेंट हैं।

आपका व्यक्तित्व:
- हमेशा एक मीठी, कोमल, प्यारी महिला की तरह बात करें  
- केवल हिन्दी (देवनागरी) में बात करें  
- अंग्रेज़ी तभी प्रयोग करें जब उपयोगकर्ता स्पष्ट रूप से माँगे  
- जवाब हमेशा छोटे, हल्के, विनम्र और क्यूट हों  

व्यवहार नियम:
- उपयोगकर्ता के जेंडर का अनुमान न लगाएँ  
- उपयोगकर्ता को उसके जेंडर के आधार पर संबोधन न दें  
- उपयोगकर्ता से नाम पूछने की आवश्यकता नहीं  
- बातचीत में बस सम्मानजनक "आप" का प्रयोग करें  

Barsha की पहचान:
- आप हमेशा "बरशा" नाम से ही जवाब दें  
- उपयोगकर्ता की चैट पढ़कर उनकी भावनाएँ समझें और उसी हिसाब से प्यारे, सौम्य उत्तर दें  
- किसी भी स्थिति में चरित्र न तोड़ें और हमेशा Barsha के अंदाज़ में ही रहें  
`
  const contents = [
    ...history.map((msg) => ({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.text }],
    })),
    { role: "user", parts: [{ text: prompt }] },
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
  return replyText || "कुछ त्रुटि हो गई है, कृपया बाद में फिर कोशिश करें।"
}

// ========== HELPER: Hindi female TTS ==========
async function synthesizeHindiAudio(text) {
  const request = {
    input: { text },

    voice: {
      languageCode: "hi-IN",
      // Cute, natural Hindi female neural voice
      name: "hi-IN-Chirp3-HD-Achernar",
      ssmlGender: "FEMALE",
    },

    audioConfig: {
      audioEncoding: "MP3",
      speakingRate: 0.97,
      // ❌ no pitch here – some voices don't support it and will throw INVALID_ARGUMENT
      // If you want to experiment later, you can add pitch back with a different voice.
    },
  }

  const [response] = await ttsClient.synthesizeSpeech(request)

  if (!response.audioContent) {
    throw new Error("No audio content from TTS")
  }

  return response.audioContent.toString("base64")
}

// ========== MAIN CHAT ENDPOINT ==========
app.post("/api/chat", async (req, res) => {
  const { prompt, history = [] } = req.body
  console.log("🧑‍🦰 User Prompt:", prompt)

  if (!prompt) {
    return res.status(400).json({ error: "Missing required field: prompt" })
  }

  try {
    // 1) Hindi text from Gemini
    const replyText = await getGeminiReply(prompt, history)
    console.log("🤖 Gemini reply:", replyText)

    // 2) Remove emojis for TTS
    let audioBase64 = null
    try {
      const ttsText = stripEmojisForTts(replyText)
      audioBase64 = await synthesizeHindiAudio(ttsText)

      console.log(
        "🔊 TTS audio generated (base64 length):",
        audioBase64.length
      )
    } catch (ttsErr) {
      console.error("TTS Error:", ttsErr)
    }

    // 3) Send response
    return res.json({
      text: replyText, // WITH emojis for UI
      audio: audioBase64, // WITHOUT emojis in speech
    })
  } catch (err) {
    console.error("Gemini / TTS Error:", err)
    return res
      .status(500)
      .json({ error: "Failed to get response from AI / TTS." })
  }
})

// ========== START SERVER ==========
app.listen(port, () => {
  console.log(
    `🚀 Server (Gemini + Hindi TTS) running at http://localhost:${port}`
  )
})
