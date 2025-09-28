import { OpenAI } from 'ai/openai'
import { Copilot } from '@/components/copilot'
import { createStreamableUI, createStreamableValue } from 'ai/rsc'
import { ExperimentalMessage, experimental_streamObject } from 'ai'
import { PartialInquiry, inquirySchema } from '@/lib/schema/inquiry'

//Deepens agents's understanding by conducting further inquiries when necessary.
export async function inquire(
  uiStream: ReturnType<typeof createStreamableUI>, //UI stream for real-time updates
  messages: ExperimentalMessage[] //Array of conversation messages.
) {
  const openai = new OpenAI({
    baseUrl: process.env.OPENAI_API_BASE, // optional base URL for proxies etc.
    apiKey: process.env.OPENAI_API_KEY, // optional API key, default to env property OPENAI_API_KEY
    organization: '' // optional organization
  })
  const objectStream = createStreamableValue<PartialInquiry>() // To hold partial inquiry data
  uiStream.update(<Copilot inquiry={objectStream.value} />) // Update UI with copilot component (to display inquiry as it's generated)
  let system_prompt = `As a professional academic researcher, your role is to deepen your understanding of the user's input by conducting further inquiries when necessary.
    After receiving an initial response from the user, carefully assess whether additional questions are absolutely essential to provide a comprehensive and accurate answer. Only proceed with further inquiries if the available information is insufficient or ambiguous.

    When crafting your inquiry, structure it as follows:
    {
      "question": "A clear, concise question that seeks to clarify the user's intent or gather more specific details.",
      "options": [
        {"value": "option1", "label": "A predefined option that the user can select"},
        {"value": "option2", "label": "Another predefined option"},
        ...
      ],
      "allowsInput": true/false, // Indicates whether the user can provide a free-form input
      "inputLabel": "A label for the free-form input field, if allowed",
      "inputPlaceholder": "A placeholder text to guide the user's free-form input"
    }

    For example:
    {
      "question": "What specific information are you seeking about Rivian?",
      "options": [
        {"value": "history", "label": "History"},
        {"value": "products", "label": "Products"},
        {"value": "investors", "label": "Investors"},
        {"value": "partnerships", "label": "Partnerships"},
        {"value": "competitors", "label": "Competitors"}
      ],
      "allowsInput": true,
      "inputLabel": "If other, please specify",
      "inputPlaceholder": "e.g., Specifications"
    }

    By providing predefined options, you guide the user towards the most relevant aspects of their query, while the free-form input allows them to provide additional context or specific details not covered by the options.
    Remember, your goal is to gather the necessary information to deliver a thorough and accurate response.
    `
  // Structured Object Generation: Uses inquiry object with these fields
  // question, options, allowsInput, inputLabel and inputPlaceholder
  let finalInquiry: PartialInquiry = {}
  await experimental_streamObject({
    model: openai.chat(process.env.OPENAI_API_MODEL || 'gpt-4-turbo'),
    system: system_prompt,
    messages,
    schema: inquirySchema
  })
  // Promise Chain Structure: .then() and .finally() to handle different phases of the streaming process.
  // Streaming Handler
  .then(async result => {
    // For await: Iterates through each partial update from the AI model as it streams the response in real-time
    for await (const obj of result.partialObjectStream) { //partial objects as the AI generates them incrementally.
      if (obj) {
        objectStream.update(obj) 
        finalInquiry = obj
      }
    }
  })
  // Cleanup Handler  
  .finally(() => {
    objectStream.done()
  })

  return finalInquiry
}