import {
  StreamableValue, //Type for streamed values
  createAI, //Sets up the AI context provider
  createStreamableUI, //Streams UI updates to the client
  createStreamableValue, //Streams values (loading states)
  getMutableAIState // Manages conversation state
} from 'ai/rsc'

import { ExperimentalMessage } from 'ai'
import { Spinner } from '@/components/ui/spinner'
import { Section } from '@/components/section'
import { FollowupPanel } from '@/components/followup-panel'
import { GenerateReview } from '@/components/generate-review'
import { inquire, researcher, taskManager, querySuggestor, reviewer } from '@/lib/agents'


async function submit(formData?: FormData, skip?: boolean, generateLiteratureReview?: boolean){
  'use server'

  const aiState = await getMutableAIState<typeof AI>() // Conversation history
  const uiStream = createStreamableUI() // Streams UI updates to the client
  const isGenerating = createStreamableValue(true) // Loading state
  const messages: ExperimentalMessage[] = aiState.get() as any
  // Nested ternary operations to conditionally assign value to userInput constant
  // if skip trthy -> assign action: skip (Users can skip an action entirely)
  // if skip falsy -> assign action: generateLiteratureReview (Users can trigger automatic literature review generation)
  // if both values falsy, it retrives a value from formData using get() method with "input" as key (Users can provide manual input through a form field)
  // const userInput = skip
  // ? `{"action": "skip"}`
  //   : generateLiteratureReview
  //     ? `{"action": "generateLiteratureReview"}`
  //     : (formData?.get(`input`) as string)
  const getUserInput = (): string => {
    if (skip) return `{"action": "skip"}`
    if (generateLiteratureReview) return `{"action": "generateLiteratureReview"}`
    return formData?.get("input") as string;
  }
  const userInput = getUserInput()

  const getContent = (): string | null => {
    if (skip) return userInput
    if (generateLiteratureReview) return userInput
    if (formData) return JSON.stringify(Object.fromEntries(formData))
    return null
  }
  const content = getContent()

  console.log('🎯 User input received:', userInput)
  console.log('📦 Form data:', formData ? Object.fromEntries(formData) : 'No form data')
  console.log('📄 Content:', content)

  // Add the user message to the state
  if (content) {
    const message = {role: 'user', content} // Appends the user message to the conversation
    messages.push(message as ExperimentalMessage) // message is added to messages array
    aiState.update([...(aiState.get() as any), message]) //Updates the AI state for persistence
  }

  //Things to know:
  // uiStream.update(): Updates the UI immediately (e.g. show a spinner)
  // uiStream.appened(): Adds new UI elements
  // uiStream.done(): Finalises the stream

  // 1. Performing async operations while streaming updates to the UI
  // 2. Calling .done() methods on uiStream, isGenerating, and aiState to properly close streams
  // 3. Updating the AI state with the final result

  async function processEvents() {
    uiStream.update(<Spinner />) // Start by displaying the spinner

    let action: any = { object: { next: 'proceed'}} // Default action is set to proceed

    // If the user skips the task, we proceed to the search
    // Calls the task manager to determine what action should be taken based on conversation history
    if (!skip && !generateLiteratureReview) action = await taskManager(messages)

    // Inquiry branch: when agent generates follow quesitons using conversation context
    if (action.object.next === 'inquire') {
      const inquiry = await inquire(uiStream, messages)
      // Cleanup and state finalization
      uiStream.done()
      isGenerating.done()
      // Current state might look like:
      // [
      // { role: 'user', content: 'What is machine learning?' },
      //   { role: 'assistant', content: 'Machine learning is...' }
      // ]
      // Spread operator puts the question inside existing array  (no mutation of original state)
      // [
      //   { role: 'user', content: 'What is machine learning?' },
      //   { role: 'assistant', content: 'Machine learning is...' },
      //   { role: 'assistant', content: 'inquiry: What are the latest developments in neural networks?' }
      // ]
      aiState.done([...aiState.get(), {role: 'assistant', content: `inquiry: ${inquiry?.question}`}])
      return
    }

    // Generate Literature Review Branch:
    // reviewer function -> ui section is with follow up actions and literature review display -> pdf gen -> update ai state
    if (generateLiteratureReview){
      const literatureReview = await reviewer(uiStream, messages)
      uiStream.append(
        <Section title="Follow-up">
          <FollowupPanel />
        </Section>
      )

      uiStream.append(
        <Section title="Literature Review">
          <p className="text-sm text-gray-700 mb-2">
            Using the papers and your past questions, generate a literature review in PDF format.
          </p>

          <GenerateReview />
        </Section>
      )

      uiStream.done()
      isGenerating.done()
      aiState.done([...aiState.get(), {role:'assistant', content: `literatureReview: ${literatureReview}`}])
      return
    }

    //  Generate the answer
    let answer = ''
    let errorOccurred = false
    const streamText = createStreamableValue<string>()
    while (answer.length == 0) {
      const { fullResponse, hasError } = await researcher(
        uiStream,
        streamText,
        messages
      )
      answer = fullResponse
      errorOccurred = hasError
    }

    streamText.done()

    if (!errorOccurred) {
      // Generate related queries
      await querySuggestor(uiStream, messages)

      // Add follow-up panel
      uiStream.append(
        <Section title="Follow-up">
          <FollowupPanel />
        </Section>
      )

      uiStream.append(
        <Section title="Literature Review">
          <p className="text-sm text-gray-700 mb-2">
            Using the papers and your past questions, generate a literature review in PDF format.
          </p>
          <GenerateReview />
        </Section>
      )
    }

    isGenerating.done(false)
    uiStream.done()
    aiState.done([...aiState.get(), { role: 'assistant', content: answer }])
  }

  processEvents()

  return {
    id: Date.now(),
    isGenerating: isGenerating.value,
    component: uiStream.value
  }
}

// Define the initial state of the AI.
const initialAIState: {
  role: 'user' | 'assistant' | 'system' | 'function' | 'tool'
  content: string
  id?: string
  name?: string
}[] = []

// The initial UI state that the client will keep track of, which contains the message IDs and their UI nodes.
const initialUIState: {
  id: number
  isGenerating: StreamableValue<boolean>
  component: React.ReactNode
}[] = []

// AI is a provider you wrap your application with so you can access AI and UI state in your components.
export const AI = createAI({
  actions: {
    submit
  },
  // Each state can be any shape of object, but for chat applications
  // it makes sense to have an array of messages. Or you may prefer something like { id: number, messages: Message[] }
  initialUIState,
  initialAIState
})