// Using the native fetch API available in Node.js 18+
import { PDFLoader } from "langchain/document_loaders/fs/pdf";
import { RecursiveCharacterTextSplitter } from "langchain/text_splitter";
import { QdrantVectorStore } from '@langchain/community/vectorstores/qdrant';
import { OpenAIEmbeddings } from '@langchain/openai';

// Document indexing pipeline
// Process academic papers and store them in a vector database for semantic search


export async function POST(request: Request){
  console.log("Registering documents on Qdrant")

  const { urls } = await request.json() // Receive list of academic paper URLs
  const pdfUrls = urls.map((url: string) => url.replace('/abs/', '/pdf/') + '.pdf'); // converts abstract page URLs to direct PDF download lists, and ensure each URL ends with .pdf

  for (const url of pdfUrls) {
    const response = await fetch(url); // Download the file
    const arrayBuffer = await response.arrayBuffer(); // Creates an array buffer
    const buffer = Buffer.from(arrayBuffer); // Convert to Buffer for compatibility
    const loader = new PDFLoader(new Blob([buffer])); // Initialise PDFLoader with the buffer
    const pages = await loader.load();  //Extract text content from all pages of the document

    // Text Chunking Stretegy
    const textSplitter = new RecursiveCharacterTextSplitter({ chunkSize: 2000}); // Extract text is split into 2000-character chunks
    const documents = await textSplitter.createDocuments(
      pages.map(p => p.pageContent), // Create manageable pieces for embedding generation
      pages.map(_ => ({url})) // Need to have metadata linking back to original pdf url
    )

    // Each text chunck is convereted into high-dimensional vector embeddings using OpenAI's embedding model.
    // Goal: Capture semantic meaning; enabling similarity based searches rathers than just keywork matching.
    const embeddings = new OpenAIEmbeddings()
    const vectorStore = await QdrantVectorStore.fromDocuments(documents, embeddings, {
      url: process.env.QDRANT_URL,
      collectionName: "arxiv-papers-1",
    })
  }

  console.log("Registered documents on Qdrant", { urls });

  return new Response(null, {
    status: 200,
    headers: {'Content-Type': 'application/json'},
  });
}

