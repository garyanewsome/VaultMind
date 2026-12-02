> **Retired 2026-12-02.** Superseded by Athenaeum (semantic search over the real vault, used by Naradi as `search_vault`), Hindsight and Naradi's repo access. Kept for reference only; not maintained.

# VaultMind // Local Knowledge Base RAG Companion

A private, entirely offline Retrieval-Augmented Generation (RAG) assistant designed to interface directly with a local directory of markdown notes. It parses fractured text, generates semantic vector embeddings, and leverages a local Large Language Model to synthesize summaries and surface hidden connections across working notes, project logs, and journals.

## Project Architecture

`VaultMind` acts as a local middleware bridge between your file repository, an embedded vector store, and a localized LLM runtime, running entirely client-side without cloud data leakage.

[Local Markdown Folder] ──► [File Scanner & Chunker] ──► [Embedding Engine]
(WIP Notes, Drafts, Logs)      (Extract Text Blocks)          (nomic-embed-text)
│
▼
[User Chat Interface] ◄─── [Local LLM Response] ◄─── [Vector Database]
(Query Input Stream)        (Ollama / Llama 3)        (ChromaDB / SQLite)


---

## Core Operational Phases

### 1. The Ingestion Pipeline (File Scanner & Parser)
* **Target Watcher:** Monitors a local folder directory for markdown (`.md`) file updates or additions.
* **Smart Chunking:** Instead of reading entire massive files as single text blocks, the script splits text by structural boundaries (headings, sub-headings, or paragraph line breaks) to preserve localized creative context.
* **Metadata Tagging:** Automatically appends the source file path, modification date, and heading parent structure to each individual chunk before storage.

### 2. Semantic Mapping (The Embedding Core)
* **Local Transformer:** Routes text chunks to a localized embedding model running inside **Ollama** (e.g., `nomic-embed-text` or `all-minilm`).
* **Vector Vectorization:** Translates human sentences into a high-dimensional mathematical coordinate array representing semantic meaning.
* **Vector DB Storage:** Commits these coordinates along with their corresponding text blocks to a localized, zero-config vector store like **ChromaDB**, **LanceDB**, or a vectorized **SQLite** database file.

### 3. Contextual Query & Retrieval Loop
* **Query Ingestion:** User queries a terminal prompt or web interface (e.g., *"What was that drum layer tweak I wanted to try on that atmospheric track?"*).
* **Mathematical Similarity Match:** The query is converted into a vector and evaluated against the database using Cosine Similarity to isolate the top 3–5 text fragments most closely related by concept.
* **Context Injection Prompt:** The engine wraps the extracted working notes inside a secure prompt envelope:
```text
  You are an advanced creative assistant. Use the following snippets of working notes 
  to answer the user's question. If the answer cannot be found in the notes, infer 
  the closest creative direction based on the user's existing ideas.
  
  --- START WORKING NOTES ---
  [Injected Text Snippet 1]
  [Injected Text Snippet 2]
  --- END WORKING NOTES ---
  
  User Question: [User Query]
```

    Local Inference Output: Passes the complete payload to a local inference model (e.g., llama3:8b or mistral:7b) to stream a clean, cohesive synthesis of your ideas back to the display.

Technical Specifications
Semantic Matching Calculation

The engine determines how closely related your query vector (A) is to a stored note chunk vector (B) using Cosine Similarity scoring:
Similarity(A,B)=∥A∥∥B∥A⋅B​=∑i=1n​Ai2​​∑i=1n​Bi2​​∑i=1n​Ai​Bi​​

Values closer to 1.0 indicate high semantic relationship, ensuring ideas with different wording but identical concepts are retrieved.
Implementation Roadmap
1. Core Service Backend (server.js or main.py)

    Establish an asynchronous loop using standard file-system utilities to read the directory.

    Write standard HTTP POST fetch requests routing text strings directly to Ollama's native endpoint: http://localhost:11434/api/embeddings.

2. Simple Console or Web Front-End (index.html)

    Build a responsive, unadorned chat interface supporting streaming text chunk intervals (ReadableStream API) for low-latency, typewriter-style responses from the local model.

Operational Prerequisites

    Local AI Framework: Ollama installed and active in the system background.

    Active Models: ollama pull llama3 (or preferred LLM) and ollama pull nomic-embed-text.

    Runtime: Node.js (LTS) or Python 3.10+.


***

You can drop this directly into a new folder whenever you're ready to tackle it. 

Where would you like to take things from here? We can sketch out a basic script to start reading markdown files and chunking text, or we can look into something else entirely.
