import mongoose from "mongoose"
// 1. Database Configuration
const MONGO_URI = 'mongodb+srv://esplanadedirectory_db_user:dZBH3mwhIKij1fcX@cluster0.dyqkqg0.mongodb.net/test' // <--- Change this
const FLOOR_ID = 123 // <--- Change to your target floorId
const TARGET_ID = 'door_gkbot_UG'
const NEW_X = 791.6818237304688 // <--- Set your new X value

// // 2. Define Schema (Must match your existing one)
// const FloorDataSchema = new mongoose.Schema({
//   updatedAt: { type: Number, required: true },
//   floorId: { type: Number, required: true, unique: true },
//   floorData: { type: mongoose.Schema.Types.Mixed, required: true },
// }, { timestamps: true })

// const FloorData = mongoose.model('FloorData', FloorDataSchema)

// async function runUpdate() {
//   try {
//     // Connect to DB
//     await mongoose.connect(MONGO_URI)
//     console.log('Connected to MongoDB...')

//     // Execute Update
//     const result = await FloorData.updateOne(
//       { floorId: FLOOR_ID },
//       {
//         $set: {
//           "floorData.$[elem].x": NEW_X,
//           "updatedAt": Date.now()
//         }
//       },
//       {
//         arrayFilters: [{ "elem.id": TARGET_ID }]
//       }
//     )

//     if (result.matchedCount === 0) {
//       console.log('❌ No document found with floorId:', FLOOR_ID)
//     } else if (result.modifiedCount === 0) {
//       console.log('⚠️ Document found, but no changes were made (Value might already be the same).')
//     } else {
//       console.log('✅ Successfully updated x to', NEW_X, 'for', TARGET_ID)
//     }

//   } catch (error) {
//     console.error('❌ Error during update:', error)
//   } finally {
//     await mongoose.connection.close()
//     process.exit()
//   }
// }

// runUpdate()



// 2. Define Schema
const FloorDataSchema = new mongoose.Schema({
  updatedAt: { type: Number, required: true },
  floorId: { type: Number, required: true, unique: true },
  floorData: { type: mongoose.Schema.Types.Mixed, required: true },
}, { timestamps: true })

const FloorData = mongoose.model('FloorData', FloorDataSchema)

async function runUpdate() {
  try {
    await mongoose.connect(MONGO_URI)
    console.log('Connected to MongoDB...')

    // Since floorData has a key "UG" which contains a "doors" array:
    const result = await FloorData.updateOne(
      { floorId: FLOOR_ID },
      {
        $set: {
          // We target the doors array specifically inside the UG object
          "floorData.UG.doors.$[elem].x": NEW_X,
          "updatedAt": Date.now()
        }
      },
      {
        // Filter the doors array to find the right ID
        arrayFilters: [{ "elem.id": TARGET_ID }]
      }
    )

    if (result.matchedCount === 0) {
      console.log('❌ No document found with floorId:', FLOOR_ID)
    } else if (result.modifiedCount === 0) {
      console.log('⚠️ Document found, but no changes made.')
    } else {
      console.log(`✅ Successfully updated ${TARGET_ID} in floor UG to x: ${NEW_X}`)
    }

  } catch (error) {
    console.error('❌ Error during update:', error)
  } finally {
    await mongoose.connection.close()
    process.exit()
  }
}

runUpdate()