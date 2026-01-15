// index2.js

import express from "express"
import cors from "cors"
import dotenv from "dotenv"
import { GoogleGenerativeAI } from "@google/generative-ai"
import textToSpeech from "@google-cloud/text-to-speech"
import mongoose from "mongoose" // 👈 1. Mongoose Import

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

// 4) MongoDB URI from .env
const MONGO_URI = process.env.MONGO_URI
if (!MONGO_URI) {
  console.error("❌ MONGO_URI not found in .env file. Database connection skipped.")
}

// 5) Flag to track DB status
let isMongoConnected = false

// ========== MONGOOSE CONNECTION LOGIC ========== 👈 2. Connection Logic
async function connectDB() {
  if (!MONGO_URI) return // Skip if URI is missing

  try {
    await mongoose.connect(MONGO_URI, {
      serverSelectionTimeoutMS: 5000, // Timeout after 5s
    })
    isMongoConnected = true
    console.log("✅ MongoDB successfully connected!")

    // Optional: Log connection events
    mongoose.connection.on('error', (err) => {
      console.error('❌ Mongoose connection error:', err)
      isMongoConnected = false
    })
    mongoose.connection.on('disconnected', () => {
      console.warn('⚠️ Mongoose disconnected!')
      isMongoConnected = false
    })

  } catch (err) {
    console.error(`❌ Failed to connect to MongoDB at ${MONGO_URI}:`, err.message)
    isMongoConnected = false
    // Exit process if connection is critical, or just log error for non-critical apps
  }
}

connectDB() // Initiate connection when the server starts
// index2.js में ChatHistory स्कीमा के नीचे या एक अलग फ़ाइल में जोड़ें

// 1. Schema Definition
const FloorDataSchema = new mongoose.Schema({
  // यह timestamp सीधे frontend से आ रहा है (Date.now())
  updatedAt: { type: Number, required: true },
  floorId: { type: Number, required: true, unique: true },
  // यह floorData ऑब्जेक्ट है (मान लें कि यह एक जटिल JSON ऑब्जेक्ट है)
  floorData: { type: mongoose.Schema.Types.Mixed, required: true },

  // MongoDB खुद भी एक createdAt/updatedAt timestamp जोड़ता है
  // लेकिन हम frontend का updatedAt भी रख रहे हैं
}, { timestamps: true })

// 2. Model Creation
const FloorData = mongoose.model('FloorData', FloorDataSchema)
// ========== MIDDLEWARE ==========
app.use(
  cors({
    origin: [
      "http://172.29.240.1:5173",
      "http://localhost:5173", // Development/Local IP (note: removed trailing '/')
      "https://nexusesplanade-bbsr.org"         // Production Domain (use 'https' for production)
    ],
    methods: "GET,POST,PATCH",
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
      // Note: Pitch is omitted as it can cause errors with some voices.
    },
  }

  const [response] = await ttsClient.synthesizeSpeech(request)

  if (!response.audioContent) {
    throw new Error("No audio content from TTS")
  }

  return response.audioContent.toString("base64")
}

// ========== CHAT HISTORY SCHEMA (Example) ========== 👈 3. Optional Schema
const chatSchema = new mongoose.Schema({
  userId: { type: String, required: true, index: true },
  userPrompt: { type: String, required: true },
  barshaResponse: { type: String, required: true },
  timestamp: { type: Date, default: Date.now },
  // You could also store the raw history array here if needed
})

const ChatHistory = mongoose.model('ChatHistory', chatSchema)


// ========== MAIN CHAT ENDPOINT ==========
app.post("/api/chat1", async (req, res) => {
  const { prompt, history = [], userId = "anonymous" } = req.body // 👈 Added userId for history tracking
  console.log("🧑‍🦰 User Prompt:", prompt)

  if (!prompt) {
    return res.status(400).json({ error: "Missing required field: prompt" })
  }

  try {
    // 1) Hindi text from Gemini
    const replyText = await getGeminiReply(prompt, history)
    console.log("🤖 Gemini reply:", replyText)

    // 2) Save chat history to MongoDB 👈 4. Saving Data
    if (isMongoConnected) {
      try {
        const chatEntry = new ChatHistory({
          userId,
          userPrompt: prompt,
          barshaResponse: replyText,
        })
        await chatEntry.save()
        console.log("💾 Chat history saved to MongoDB.")
      } catch (dbErr) {
        console.error("❌ DB Save Error:", dbErr.message)
        // Continue execution even if DB save fails
      }
    }


    // 3) Remove emojis for TTS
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

    // 4) Send response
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
// index2.js में /api/chat के नीचे जोड़ें

// ========== FLOOR DATA SAVE ENDPOINT ==========
app.post("/api/saveFloorData", async (req, res) => {
  // 1. Check DB Connection
  if (!isMongoConnected) {
    return res.status(503).json({ error: "Database connection is unavailable." })
  }

  // 2. Extract Data and the permanent floorId from Request Body
  // NOTE: सुनिश्चित करें कि Frontend floorId भेज रहा है, जैसे:
  // body: JSON.stringify({ data: {...}, floorId: "main_level_1" })
  const { data, floorId } = req.body

  // Validation: floorId और आवश्यक डेटा की जाँच करें
  if (!floorId || !data || !data.floorData || data.updatedAt === undefined) {
    console.error("❌ Invalid data or missing floorId:", req.body)
    return res.status(400).json({ error: "Missing required floorId or data fields." })
  }

  // वह डेटा जिसे हम या तो अपडेट करेंगे या नया बनाएंगे
  const updatePayload = {
    updatedAt: data.updatedAt,
    floorData: data.floorData,
    floorId: floorId // सुनिश्चित करें कि ID डेटा में भी सेट हो
  }

  try {
    // 3. findOneAndUpdate का उपयोग करके Upsert लॉजिक लागू करें
    const result = await FloorData.findOneAndUpdate(
      { floorId: floorId }, // Query: इस floorId वाले डॉक्यूमेंट को खोजें
      updatePayload,        // Update: इस डेटा से अपडेट करें
      {
        new: true,        // हमें अपडेटेड डॉक्यूमेंट वापस चाहिए
        upsert: true      // 👈 Key Logic: अगर नहीं मिला, तो नया बनाओ
      }
    )

    // चेक करें कि यह नया बना है या अपडेट हुआ है
    const action = result.__v === 0 ? 'created' : 'updated'

    console.log(`💾 Floor data for ID ${floorId} was ${action}.`)

    // 4. Send success response
    return res.status(201).json({
      message: `Floor data ${action} successfully`,
      _id: result._id,
      action: action
    })

  } catch (err) {
    console.error("❌ MongoDB Save/Update Error:", err)
    // यदि unique key (floorId) constraint error है, तो 409 Conflict भेज सकते हैं
    return res.status(500).json({ error: "Failed to save/update data to the database." })
  }
})
// index2.js में जोड़ें

// ========== FLOOR DATA GET ENDPOINT ==========
app.get("/api/getLatestFloorData", async (req, res) => {
  if (!isMongoConnected) {
    return res.status(503).json({ error: "Database connection is unavailable." })
  }

  try {
    // 1. Find the most recent document
    const latestData = await FloorData.findOne({})
      .sort({ updatedAt: -1 }) // Sort by updatedAt field in descending order
      .limit(1) // Get only the first (latest) one

    if (!latestData) {
      return res.status(404).json({ message: "No floor data found in the database." })
    }

    // 2. Send the data back
    return res.status(200).json({
      // हम केवल वह डेटा भेजेंगे जिसकी frontend को जरूरत है
      floorData: latestData.floorData,
      updatedAt: latestData.updatedAt
    })

  } catch (err) {
    console.error("❌ MongoDB Fetch Error:", err)
    return res.status(500).json({ error: "Failed to fetch data from the database." })
  }
})
const VideoSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  url: {
    type: String, // This will be the secure_url from Cloudinary
    required: true
  },
  cloudinaryId: {
    type: String, // Store the public_id to allow for easy deletion/editing
    required: true
  },
  sequence: {
    type: Number,
    default: 0,
    required: true
  },
  isActive: {
    type: Boolean,
    default: true // Allows admin to temporarily hide a video without deleting it
  },
  duration: {
    type: Number, // Optional: useful for progress bars or UI estimates
    default: 0
  },
  createdAt: {
    type: Date,
    default: Date.now
  }
})

// Indexing sequence for faster sorting during GET requests
VideoSchema.index({ sequence: 1 })

const Video = mongoose.model('Video', VideoSchema)
import { v2 as cloudinary } from 'cloudinary'
import { CloudinaryStorage } from 'multer-storage-cloudinary'
import multer from 'multer'

// ========== CLOUDINARY CONFIG ==========
cloudinary.config({
  cloud_name: process.env.CLOUD_NAME,
  api_key: process.env.API_KEY,
  api_secret: process.env.API_SECRET
})

const storage = new CloudinaryStorage({
  cloudinary: cloudinary,
  params: {
    resource_type: 'video', // 👈 Crucial for video files
    folder: 'kiosk_videos',
    format: 'mp4',
  },
})

const upload = multer({ storage })

// ========== VIDEO ROUTES ==========

// 1. Upload Video & Save to DB
app.post('/api/videos/upload', upload.single('video'), async (req, res) => {
  try {
    const { title, sequence } = req.body

    if (!req.file) {
      return res.status(400).json({ error: "No video file provided" })
    }

    const newVideo = await Video.create({
      url: req.file.path,            // The Cloudinary URL
      cloudinaryId: req.file.filename, // The public_id for deletion
      title: title || req.file.originalname,
      sequence: parseInt(sequence) || 0
    })

    res.status(201).json(newVideo)
  } catch (err) {
    console.error("Upload Error:", err)
    res.status(500).json({ error: err.message })
  }
})

// 2. Get All Videos (Sorted)
app.get('/api/videos', async (req, res) => {
  try {
    const playlist = await Video.find().sort({ sequence: 1 })
    res.json(playlist)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// 3. Delete Video from DB & Cloudinary
app.delete('/api/videos/:id', async (req, res) => {
  try {
    const video = await Video.findById(req.params.id)
    if (!video) return res.status(404).json({ error: "Video not found" })

    // Delete from Cloudinary first
    await cloudinary.uploader.destroy(video.cloudinaryId, { resource_type: 'video' })

    // Delete from MongoDB
    await Video.findByIdAndDelete(req.params.id)

    res.json({ message: "Video deleted successfully" })
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// Update video title or sequence
app.patch('/api/videos/:id', async (req, res) => {
  try {
    const { title, sequence, isActive } = req.body
    const updateData = {}

    if (title !== undefined) updateData.title = title
    if (sequence !== undefined) updateData.sequence = parseInt(sequence)
    if (isActive !== undefined) updateData.isActive = isActive

    const updatedVideo = await Video.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true }
    )

    if (!updatedVideo) return res.status(404).json({ error: "Video not found" })
    res.json(updatedVideo)
  } catch (err) {
    res.status(500).json({ error: err.message })
  }
})

// ========== START SERVER ==========
app.listen(port, () => {
  console.log(
    `🚀 Server (Gemini + Hindi TTS) running at http://localhost:${port}`
  )
})