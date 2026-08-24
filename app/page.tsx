"use client";

import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { supabase } from "../lib/supabase";
import jsPDF from "jspdf";

type Message = {
  role: "user" | "assistant";
  content: string;
  image?: string;
  fileName?: string;
};

type Memory = {
  id: number;
  content: string;
};

type Attachment = {
  file: File;
  preview: string;
  type: "image" | "pdf" | "video";
};

export default function Home() {
  const [message, setMessage] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [memories, setMemories] = useState<Memory[]>([]);
  const [isThinking, setIsThinking] = useState(false);

  const [userEmail, setUserEmail] = useState<string | null>(null);

  const [showAuth, setShowAuth] = useState(false);
  const [authMode, setAuthMode] =
    useState<"signin" | "signup">("signin");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [authLoading, setAuthLoading] = useState(false);
  const [authMessage, setAuthMessage] = useState("");

  const [copiedCode, setCopiedCode] = useState("");
  const [copiedMessage, setCopiedMessage] =
    useState<number | null>(null);

  const [attachment, setAttachment] =
    useState<Attachment | null>(null);

  const fileInputRef =
    useRef<HTMLInputElement>(null);

  const messagesEndRef =
    useRef<HTMLDivElement>(null);

  const suggestions = [
    "Solve this question paper",
    "Analyze an image",
    "Explain this topic",
    "Help me code",
    "Create study notes",
    "Research a topic",
    "Generate an image",
  ];

  // --------------------------------
  // LOAD USER + AUTH
  // --------------------------------

  useEffect(() => {
    async function loadUser() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        setUserEmail(user.email ?? null);
        await loadMemories(user.id);
      }
    }

    loadUser();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(
      async (_event, session) => {
        if (session?.user) {
          setUserEmail(session.user.email ?? null);
          await loadMemories(session.user.id);
        } else {
          setUserEmail(null);
          setMemories([]);
        }
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // --------------------------------
  // LOAD MEMORIES
  // --------------------------------

  async function loadMemories(userId: string) {
    const { data, error } = await supabase
      .from("memories")
      .select("id, content")
      .eq("user_id", userId)
      .order("created_at", {
        ascending: true,
      });

    if (error) {
      console.error("Load memories error:", error);
      return;
    }

    setMemories(data ?? []);
  }

  // --------------------------------
  // SAVE MEMORY
  // --------------------------------

  async function saveMemory(content: string) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user || !content.trim()) return;

    const { data, error } = await supabase
      .from("memories")
      .insert({
        user_id: user.id,
        content: content.trim(),
      })
      .select("id, content")
      .single();

    if (error) {
      console.error("Save memory error:", error);
      return;
    }

    if (data) {
      setMemories((previous) => [
        ...previous,
        data,
      ]);
    }
  }

  // --------------------------------
  // DELETE MEMORY
  // --------------------------------

  async function deleteMemory(id: number) {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const { error } = await supabase
      .from("memories")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (error) {
      console.error("Delete memory error:", error);
      return;
    }

    setMemories((previous) =>
      previous.filter(
        (memory) => memory.id !== id
      )
    );
  }

  // --------------------------------
  // CLEAR MEMORY
  // --------------------------------

  async function clearAllMemories() {
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) return;

    const { error } = await supabase
      .from("memories")
      .delete()
      .eq("user_id", user.id);

    if (error) {
      console.error(
        "Clear memories error:",
        error
      );
      return;
    }

    setMemories([]);
  }

  // --------------------------------
  // AUTO SCROLL
  // --------------------------------

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth",
    });
  }, [messages, isThinking]);

  // --------------------------------
  // FILE UPLOAD
  // --------------------------------

  function handleFileSelect(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (
      !file.type.startsWith("image/") &&
      file.type !== "application/pdf" &&
      !file.type.startsWith("video/")
    ) {
      alert(
        "Please upload an image, PDF, or video."
      );

      event.target.value = "";
      return;
    }

    const maxSize = 20 * 1024 * 1024;

    if (file.size > maxSize) {
      alert(
        "File is too large. Please upload a file smaller than 20 MB."
      );

      event.target.value = "";
      return;
    }

    let type:
      | "image"
      | "pdf"
      | "video";

    if (file.type.startsWith("image/")) {
      type = "image";
    } else if (
      file.type === "application/pdf"
    ) {
      type = "pdf";
    } else {
      type = "video";
    }

    const preview =
      URL.createObjectURL(file);

    setAttachment({
      file,
      preview,
      type,
    });

    event.target.value = "";
  }

  // --------------------------------
  // REMOVE FILE
  // --------------------------------

  function removeAttachment() {
    if (attachment) {
      URL.revokeObjectURL(
        attachment.preview
      );
    }

    setAttachment(null);
  }

  // --------------------------------
  // FILE TO BASE64
  // --------------------------------

  function fileToBase64(
    file: File
  ): Promise<string> {
    return new Promise(
      (resolve, reject) => {
        const reader = new FileReader();

        reader.onload = () => {
          resolve(
            reader.result as string
          );
        };

        reader.onerror = reject;

        reader.readAsDataURL(file);
      }
    );
  }

  // --------------------------------
  // IMAGE GENERATION
  // --------------------------------

  async function generateImage(
    prompt: string
  ) {
    const response = await fetch(
      "/api/generate-image",
      {
        method: "POST",

        headers: {
          "Content-Type":
            "application/json",
        },

        body: JSON.stringify({
          prompt,
        }),
      }
    );

    const data =
      await response.json();

    if (!response.ok) {
      throw new Error(
        data.error ||
          "Image generation failed."
      );
    }

    if (!data.imageUrl) {
      throw new Error(
        "No image was returned."
      );
    }

    return data.imageUrl;
  }

  // --------------------------------
  // SIGN UP
  // --------------------------------

  async function handleSignUp() {
    if (
      !email.trim() ||
      !password.trim()
    ) {
      setAuthMessage(
        "Please enter your email and password."
      );
      return;
    }

    if (password.length < 6) {
      setAuthMessage(
        "Password must be at least 6 characters."
      );
      return;
    }

    setAuthLoading(true);
    setAuthMessage("");

    try {
      const { data, error } =
        await supabase.auth.signUp({
          email: email.trim(),
          password,
        });

      if (error) {
        setAuthMessage(error.message);
        return;
      }

      if (data.session) {
        setUserEmail(
          data.user?.email ??
            email.trim()
        );

        setShowAuth(false);
        setEmail("");
        setPassword("");
        setAuthMessage("");
      } else {
        setAuthMessage(
          "Account created! Please check your email and confirm your account before signing in."
        );
      }
    } catch (error) {
      console.error(
        "Signup error:",
        error
      );

      setAuthMessage(
        "Something went wrong. Please try again."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // --------------------------------
  // SIGN IN
  // --------------------------------

  async function handleSignIn() {
    if (
      !email.trim() ||
      !password.trim()
    ) {
      setAuthMessage(
        "Please enter your email and password."
      );
      return;
    }

    setAuthLoading(true);
    setAuthMessage("");

    try {
      const { data, error } =
        await supabase.auth.signInWithPassword(
          {
            email: email.trim(),
            password,
          }
        );

      if (error) {
        setAuthMessage(error.message);
        return;
      }

      setUserEmail(
        data.user?.email ??
          email.trim()
      );

      if (data.user) {
        await loadMemories(
          data.user.id
        );
      }

      setShowAuth(false);
      setEmail("");
      setPassword("");
      setAuthMessage("");
    } catch (error) {
      console.error(
        "Signin error:",
        error
      );

      setAuthMessage(
        "Something went wrong. Please try again."
      );
    } finally {
      setAuthLoading(false);
    }
  }

  // --------------------------------
  // LOGOUT
  // --------------------------------

  async function handleLogout() {
    const { error } =
      await supabase.auth.signOut({
        scope: "local",
      });

    if (error) {
      console.error(
        "Logout error:",
        error
      );
      return;
    }

    setUserEmail(null);
    setMemories([]);
    setMessages([]);
    setMessage("");
    removeAttachment();
  }

  // --------------------------------
  // SEND MESSAGE
  // --------------------------------

  async function sendMessage(
    customMessage?: string
  ) {
    const text =
      customMessage !== undefined
        ? customMessage
        : message;

    if (
      (!text.trim() &&
        !attachment) ||
      isThinking
    ) {
      return;
    }

    const userMessage =
      text.trim() ||
      "Please analyze this file.";

    setIsThinking(true);

    // --------------------------------
    // IMAGE REQUEST DETECTION
    // --------------------------------

    const lowerText =
      userMessage.toLowerCase();

    const imageRequest =
      lowerText.includes(
        "generate an image"
      ) ||
      lowerText.includes(
        "generate image"
      ) ||
      lowerText.includes(
        "create an image"
      ) ||
      lowerText.includes(
        "create image"
      ) ||
      lowerText.includes(
        "make an image"
      ) ||
      lowerText.includes(
        "make image"
      ) ||
      lowerText.includes(
        "draw an image"
      ) ||
      lowerText.includes(
        "draw image"
      ) ||
      lowerText.includes(
        "generate a picture"
      ) ||
      lowerText.includes(
        "create a picture"
      ) ||
      lowerText.includes(
        "make a picture"
      );

    // --------------------------------
    // GENERATE IMAGE
    // --------------------------------

    if (
      imageRequest &&
      !attachment
    ) {
      try {
        setMessages(
          (previous) => [
            ...previous,
            {
              role: "user",
              content:
                userMessage,
            },
          ]
        );

        setMessage("");

        const imageUrl =
          await generateImage(
            userMessage
          );

        setMessages(
          (previous) => [
            ...previous,
            {
              role: "assistant",
              content:
                "🖼️ Here is your generated image.",
              image: imageUrl,
            },
          ]
        );

        return;
      } catch (error) {
        console.error(
          "Image generation error:",
          error
        );

        setMessages(
          (previous) => [
            ...previous,
            {
              role: "assistant",
              content:
                error instanceof Error
                  ? error.message
                  : "Sorry, I couldn't generate the image.",
            },
          ]
        );

        return;
      } finally {
        setIsThinking(false);
      }
    }

    try {
      let imageData:
        | string
        | null = null;

      // --------------------------------
      // IMAGE UPLOAD
      // --------------------------------

      if (
        attachment &&
        attachment.type ===
          "image"
      ) {
        imageData =
          await fileToBase64(
            attachment.file
          );
      }

      // --------------------------------
      // USER MESSAGE
      // --------------------------------

      const newUserMessage: Message =
        {
          role: "user",
          content: userMessage,
          image:
            imageData ||
            undefined,
          fileName:
            attachment?.file.name,
        };

      const updatedMessages = [
        ...messages,
        newUserMessage,
      ];

      setMessages(
        updatedMessages
      );

      setMessage("");

      // --------------------------------
      // SEND TO CHAT API
      // --------------------------------

      const response =
        await fetch(
          "/api/chat",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              messages:
                updatedMessages.map(
                  (msg) => ({
                    role: msg.role,
                    content:
                      msg.content,
                  })
                ),

              memories,

              userEmail,

              image: imageData,

              fileName:
                attachment?.file
                  .name,

              fileType:
                attachment?.file
                  .type,
            }),
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Something went wrong."
        );
      }

      // --------------------------------
      // AI RESPONSE
      // --------------------------------

      setMessages(
        (previous) => [
          ...previous,
          {
            role: "assistant",
            content:
              data.reply ||
              "I couldn't generate a response.",
          },
        ]
      );

      // --------------------------------
      // MEMORY
      // --------------------------------

      if (
        data.memory &&
        userEmail
      ) {
        await saveMemory(
          data.memory
        );
      }

      removeAttachment();
    } catch (error) {
      console.error(
        "Chat error:",
        error
      );

      setMessages(
        (previous) => [
          ...previous,
          {
            role: "assistant",
            content:
              error instanceof Error
                ? error.message
                : "Sorry, something went wrong.",
          },
        ]
      );
    } finally {
      setIsThinking(false);
    }
  }

  // --------------------------------
  // REGENERATE
  // --------------------------------

  async function regenerateMessage(
    index: number
  ) {
    if (isThinking) return;

    const userMessage =
      messages[index - 1];

    if (
      !userMessage ||
      userMessage.role !==
        "user"
    ) {
      return;
    }

    setIsThinking(true);

    try {
      const imageData =
        userMessage.image ||
        null;

      const conversationBeforeUser =
        messages.slice(
          0,
          index - 1
        );

      const updatedMessages = [
        ...conversationBeforeUser,
        {
          role:
            "user" as const,
          content:
            userMessage.content,
        },
      ];

      const response =
        await fetch(
          "/api/chat",
          {
            method: "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body: JSON.stringify({
              messages:
                updatedMessages,

              memories,

              userEmail,

              image: imageData,

              fileName:
                userMessage.fileName,
            }),
          }
        );

      const data =
        await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            "Regeneration failed."
        );
      }

      setMessages([
        ...updatedMessages,
        {
          role: "assistant",
          content:
            data.reply,
        },
      ]);
    } catch (error) {
      console.error(
        "Regenerate error:",
        error
      );
    } finally {
      setIsThinking(false);
    }
  }

  // --------------------------------
  // COPY RESPONSE
  // --------------------------------

  async function copyResponse(
    content: string,
    index: number
  ) {
    try {
      await navigator.clipboard.writeText(
        content
      );

      setCopiedMessage(index);

      setTimeout(() => {
        setCopiedMessage(null);
      }, 2000);
    } catch (error) {
      console.error(
        "Copy failed:",
        error
      );
    }
  }

  // --------------------------------
  // COPY CODE
  // --------------------------------

  async function copyCode(
    code: string
  ) {
    try {
      await navigator.clipboard.writeText(
        code
      );

      setCopiedCode(code);

      setTimeout(() => {
        setCopiedCode("");
      }, 2000);
    } catch (error) {
      console.error(
        "Copy failed:",
        error
      );
    }
  }

  // --------------------------------
  // GENERATE PDF
  // --------------------------------

  function generatePDF(
    content: string
  ) {
    try {
      const pdf = new jsPDF();

      const cleanText =
        content
          .replace(
            /[#*_`]/g,
            ""
          )
          .replace(
            /\[(.*?)\]\(.*?\)/g,
            "$1"
          );

      const lines =
        pdf.splitTextToSize(
          cleanText,
          180
        );

      let y = 20;

      pdf.setFontSize(18);

      pdf.text(
        "Usekaro AI",
        15,
        y
      );

      y += 12;

      pdf.setFontSize(11);

      for (
        const line of lines
      ) {
        if (y > 280) {
          pdf.addPage();
          y = 20;
        }

        pdf.text(
          line,
          15,
          y
        );

        y += 7;
      }

      pdf.save(
        "usekaro-ai-answer.pdf"
      );
    } catch (error) {
      console.error(
        "PDF generation error:",
        error
      );
    }
  }

  // --------------------------------
  // NEW CHAT
  // --------------------------------

  function startNewChat() {
    setMessages([]);
    setMessage("");
    setIsThinking(false);
    removeAttachment();
  }

  // --------------------------------
  // AUTH
  // --------------------------------

  function openSignIn() {
    setAuthMode("signin");
    setAuthMessage("");
    setShowAuth(true);
  }

  function openSignUp() {
    setAuthMode("signup");
    setAuthMessage("");
    setShowAuth(true);
  }

  function closeAuth() {
    if (authLoading) return;

    setShowAuth(false);
    setAuthMessage("");
    setEmail("");
    setPassword("");
  }

  // --------------------------------
  // UI
  // --------------------------------

  return (
    <main className="min-h-screen bg-black text-white">

      {/* HEADER */}

      <header className="flex items-center justify-between border-b border-white/10 px-4 py-4 sm:px-6">

        <div className="flex items-center gap-3">

          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white font-bold text-black">
            U
          </div>

          <h1 className="text-lg font-semibold sm:text-xl">
            Usekaro AI
          </h1>

        </div>

        <div className="flex items-center gap-2">

          {userEmail &&
            memories.length >
              0 && (
              <button
                onClick={
                  clearAllMemories
                }
                className="hidden rounded-full border border-white/15 px-4 py-2 text-sm text-white/60 transition hover:bg-white/10 sm:block"
              >
                Clear Memory
              </button>
            )}

          {messages.length >
            0 && (
            <button
              onClick={
                startNewChat
              }
              className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
            >
              + New Chat
            </button>
          )}

          {userEmail ? (
            <div className="flex items-center gap-2">

              <div className="hidden max-w-[180px] truncate rounded-full border border-white/10 px-3 py-2 text-xs text-white/50 sm:block">
                {userEmail}
              </div>

              <button
                onClick={
                  handleLogout
                }
                className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
              >
                Logout
              </button>

            </div>
          ) : (
            <button
              onClick={
                openSignIn
              }
              className="rounded-full border border-white/15 px-4 py-2 text-sm text-white/80 transition hover:bg-white/10"
            >
              Sign in
            </button>
          )}

        </div>

      </header>

      {/* MAIN */}

      <section className="mx-auto flex min-h-[calc(100vh-73px)] w-full max-w-4xl flex-col px-4 py-8 sm:px-6 sm:py-16">

        {/* EMPTY SCREEN */}

        {messages.length ===
          0 && (
          <div className="flex flex-1 flex-col items-center justify-center text-center">

            <div className="mb-5 rounded-full border border-white/10 bg-white/5 px-4 py-2 text-sm text-white/60">
              ✦ Your AI workspace
            </div>

            <h2 className="text-4xl font-semibold tracking-tight sm:text-6xl">
              What can I help you
              <span className="block text-white/50">
                with today?
              </span>
            </h2>

            <p className="mx-auto mt-5 max-w-xl text-sm leading-6 text-white/50 sm:text-base">
              Ask questions, upload
              images, analyze
              documents, solve
              question papers,
              create PDFs, generate
              images, write code,
              and explore ideas.
            </p>

            {!userEmail && (
              <button
                onClick={
                  openSignUp
                }
                className="mt-6 rounded-xl bg-white px-5 py-3 text-sm font-medium text-black transition hover:bg-white/90"
              >
                Create your free
                account
              </button>
            )}

          </div>
        )}

        {/* CHAT */}

        {messages.length >
          0 && (
          <div className="flex-1 space-y-6 overflow-y-auto py-6">

            {messages.map(
              (
                msg,
                index
              ) => (
                <div
                  key={index}
                  className={`flex ${
                    msg.role ===
                    "user"
                      ? "justify-end"
                      : "justify-start"
                  }`}
                >

                  <div
                    className={`max-w-[95%] rounded-2xl px-4 py-3 text-sm leading-6 sm:max-w-[85%] ${
                      msg.role ===
                      "user"
                        ? "bg-white text-black"
                        : "border border-white/10 bg-white/5 text-white/80"
                    }`}
                  >

                    {/* IMAGE */}

                    {msg.image && (
                      <div className="mb-3">

                        <img
                          src={
                            msg.image
                          }
                          alt={
                            msg.role ===
                            "assistant"
                              ? "AI generated image"
                              : msg.fileName ||
                                "Uploaded image"
                          }
                          className="max-h-[600px] w-auto max-w-full rounded-xl object-contain"
                        />

                        {msg.fileName && (
                          <div className="mt-2 text-xs opacity-60">
                            📎{" "}
                            {
                              msg.fileName
                            }
                          </div>
                        )}

                      </div>
                    )}

                    {/* USER MESSAGE */}

                    {msg.role ===
                    "user" ? (
                      <div className="whitespace-pre-wrap">
                        {
                          msg.content
                        }
                      </div>
                    ) : (

                      <>

                        <div className="prose prose-invert max-w-none prose-headings:mb-3 prose-headings:mt-4 prose-p:my-2 prose-li:my-0">

                          <ReactMarkdown
                            remarkPlugins={[
                              remarkGfm,
                            ]}
                            components={{
                              a: ({
                                href,
                                children,
                              }) => (
                                <a
                                  href={
                                    href
                                  }
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-white underline underline-offset-2 hover:text-white/70"
                                >
                                  {
                                    children
                                  }
                                </a>
                              ),

                              code: ({
                                className,
                                children,
                                ...props
                              }) => {

                                const match =
                                  /language-(\w+)/.exec(
                                    className ||
                                      ""
                                  );

                                const code =
                                  String(
                                    children
                                  ).replace(
                                    /\n$/,
                                    ""
                                  );

                                if (
                                  match
                                ) {
                                  return (
                                    <div className="my-4 overflow-hidden rounded-xl border border-white/10 bg-black">

                                      <div className="flex items-center justify-between border-b border-white/10 px-4 py-2">

                                        <span className="text-xs text-white/40">
                                          {
                                            match[1]
                                          }
                                        </span>

                                        <button
                                          onClick={() =>
                                            copyCode(
                                              code
                                            )
                                          }
                                          className="rounded-md px-2 py-1 text-xs text-white/50 transition hover:bg-white/10 hover:text-white"
                                        >
                                          {copiedCode ===
                                          code
                                            ? "Copied!"
                                            : "Copy"}
                                        </button>

                                      </div>

                                      <pre className="overflow-x-auto p-4 text-sm leading-6">
                                        <code>
                                          {
                                            code
                                          }
                                        </code>
                                      </pre>

                                    </div>
                                  );
                                }

                                return (
                                  <code
                                    className="rounded-md bg-white/10 px-1.5 py-0.5 text-sm"
                                    {...props}
                                  >
                                    {
                                      children
                                    }
                                  </code>
                                );
                              },

                              pre: ({
                                children,
                              }) => (
                                <div className="overflow-x-auto">
                                  {
                                    children
                                  }
                                </div>
                              ),
                            }}
                          >
                            {
                              msg.content
                            }
                          </ReactMarkdown>

                        </div>

                        {/* RESPONSE ACTIONS */}

                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">

                          <button
                            onClick={() =>
                              copyResponse(
                                msg.content,
                                index
                              )
                            }
                            className="rounded-md px-2 py-1 text-xs text-white/40 transition hover:bg-white/10 hover:text-white"
                          >
                            {copiedMessage ===
                            index
                              ? "✓ Copied"
                              : "📋 Copy"}
                          </button>

                          <button
                            onClick={() =>
                              generatePDF(
                                msg.content
                              )
                            }
                            className="rounded-md px-2 py-1 text-xs text-white/40 transition hover:bg-white/10 hover:text-white"
                          >
                            📄 PDF
                          </button>

                          {index >
                            0 &&
                            messages[
                              index -
                                1
                            ]?.role ===
                              "user" && (
                              <button
                                onClick={() =>
                                  regenerateMessage(
                                    index
                                  )
                                }
                                disabled={
                                  isThinking
                                }
                                className="rounded-md px-2 py-1 text-xs text-white/40 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                              >
                                🔄 Regenerate
                              </button>
                            )}

                        </div>

                      </>
                    )}

                  </div>

                </div>
              )
            )}

            {/* THINKING */}

            {isThinking && (
              <div className="flex justify-start">

                <div className="flex items-center gap-2 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/50">

                  <span className="animate-pulse">
                    ●
                  </span>

                  <span>
                    Usekaro AI is thinking...
                  </span>

                </div>

              </div>
            )}

            <div
              ref={
                messagesEndRef
              }
            />

          </div>
        )}

        {/* INPUT */}

        <div className="mt-6">

          {/* ATTACHMENT PREVIEW */}

          {attachment && (
            <div className="mb-3 rounded-2xl border border-white/10 bg-white/5 p-3">

              <div className="flex items-center justify-between">

                <div className="flex items-center gap-3">

                  {attachment.type ===
                    "image" && (
                    <img
                      src={
                        attachment.preview
                      }
                      alt="Preview"
                      className="h-16 w-16 rounded-xl object-cover"
                    />
                  )}

                  {attachment.type ===
                    "pdf" && (
                    <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-white/10 text-2xl">
                      📄
                    </div>
                  )}

                  {attachment.type ===
                    "video" && (
                    <video
                      src={
                        attachment.preview
                      }
                      className="h-16 w-16 rounded-xl object-cover"
                    />
                  )}

                  <div>

                    <div className="max-w-[220px] truncate text-sm text-white/80">
                      {
                        attachment
                          .file
                          .name
                      }
                    </div>

                    <div className="text-xs text-white/30">
                      {attachment.type.toUpperCase()}
                    </div>

                  </div>

                </div>

                <button
                  onClick={
                    removeAttachment
                  }
                  className="rounded-full px-3 py-2 text-white/40 hover:bg-white/10 hover:text-white"
                >
                  ✕
                </button>

              </div>

            </div>
          )}

          {/* INPUT BOX */}

          <div className="rounded-2xl border border-white/15 bg-white/5 p-3 shadow-2xl">

            <textarea
              value={message}
              onChange={(e) =>
                setMessage(
                  e.target.value
                )
              }
              onKeyDown={(e) => {

                if (
                  e.key ===
                    "Enter" &&
                  !e.shiftKey
                ) {
                  e.preventDefault();
                  sendMessage();
                }

              }}
              placeholder={
                attachment
                  ? "Ask Usekaro AI about this file..."
                  : "Ask Usekaro AI anything..."
              }
              rows={3}
              className="w-full resize-none bg-transparent px-3 py-2 text-base text-white outline-none placeholder:text-white/30"
            />

            <div className="flex items-center justify-between gap-3 px-2 pt-2">

              <div className="flex items-center gap-2">

                {/* FILE INPUT */}

                <input
                  ref={
                    fileInputRef
                  }
                  type="file"
                  accept="image/*,application/pdf,video/*"
                  onChange={
                    handleFileSelect
                  }
                  className="hidden"
                />

                <button
                  onClick={() =>
                    fileInputRef.current?.click()
                  }
                  disabled={
                    isThinking
                  }
                  className="rounded-xl border border-white/10 px-3 py-2 text-sm text-white/60 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
                >
                  📎 Attach
                </button>

                <span className="hidden text-xs text-white/25 sm:block">
                  Image • PDF • Video
                </span>

              </div>

              <button
                onClick={() =>
                  sendMessage()
                }
                disabled={
                  (!message.trim() &&
                    !attachment) ||
                  isThinking
                }
                className="rounded-xl bg-white px-4 py-2 text-sm font-medium text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-30"
              >
                {isThinking
                  ? "Thinking..."
                  : "Send ↑"}
              </button>

            </div>

          </div>

          {/* SUGGESTIONS */}

          {messages.length ===
            0 && (
            <div className="mt-5 flex flex-wrap justify-center gap-2">

              {suggestions.map(
                (
                  suggestion
                ) => (
                  <button
                    key={
                      suggestion
                    }
                    onClick={() =>
                      setMessage(
                        suggestion
                      )
                    }
                    className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-white/60 transition hover:bg-white/10 hover:text-white sm:px-4 sm:text-sm"
                  >
                    {
                      suggestion
                    }
                  </button>
                )
              )}

            </div>
          )}

          {/* MEMORY */}

          {userEmail &&
            memories.length >
              0 && (
              <div className="mt-8">

                <div className="mb-3 text-sm font-medium text-white/60">
                  🧠 Usekaro Memory
                  <span className="ml-2 text-xs text-white/25">
                    Cloud
                  </span>
                </div>

                <div className="space-y-2">

                  {memories.map(
                    (
                      memory
                    ) => (
                      <div
                        key={
                          memory.id
                        }
                        className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3"
                      >

                        <span className="text-sm text-white/60">
                          {
                            memory.content
                          }
                        </span>

                        <button
                          onClick={() =>
                            deleteMemory(
                              memory.id
                            )
                          }
                          className="ml-4 text-xs text-white/30 hover:text-white"
                        >
                          Delete
                        </button>

                      </div>
                    )
                  )}

                </div>

              </div>
            )}

          <p className="mt-5 text-center text-xs text-white/25">
            Usekaro AI can make mistakes.
            Check important information.
          </p>

        </div>

      </section>

      {/* AUTH MODAL */}

      {showAuth && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm">

          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-[#0b0b0b] p-6 shadow-2xl">

            <div className="mb-6 flex items-center justify-between">

              <div>

                <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-white font-bold text-black">
                  U
                </div>

                <h2 className="text-2xl font-semibold">
                  {authMode ===
                  "signin"
                    ? "Welcome back"
                    : "Create your account"}
                </h2>

                <p className="mt-1 text-sm text-white/40">
                  {authMode ===
                  "signin"
                    ? "Sign in to continue using Usekaro AI."
                    : "Create your free Usekaro AI account."}
                </p>

              </div>

              <button
                onClick={
                  closeAuth
                }
                className="rounded-full px-3 py-2 text-white/40 hover:bg-white/10 hover:text-white"
              >
                ✕
              </button>

            </div>

            <label className="mb-2 block text-sm text-white/60">
              Email
            </label>

            <input
              type="email"
              value={email}
              onChange={(e) =>
                setEmail(
                  e.target.value
                )
              }
              placeholder="you@example.com"
              autoComplete="email"
              className="mb-4 w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-white/30"
            />

            <label className="mb-2 block text-sm text-white/60">
              Password
            </label>

            <input
              type="password"
              value={password}
              onChange={(e) =>
                setPassword(
                  e.target.value
                )
              }
              onKeyDown={(e) => {

                if (
                  e.key ===
                  "Enter"
                ) {
                  if (
                    authMode ===
                    "signin"
                  ) {
                    handleSignIn();
                  } else {
                    handleSignUp();
                  }
                }

              }}
              placeholder="At least 6 characters"
              autoComplete={
                authMode ===
                "signin"
                  ? "current-password"
                  : "new-password"
              }
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-white/30"
            />

            {authMessage && (
              <div className="mt-4 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white/60">
                {
                  authMessage
                }
              </div>
            )}

            <button
              onClick={
                authMode ===
                "signin"
                  ? handleSignIn
                  : handleSignUp
              }
              disabled={
                authLoading
              }
              className="mt-5 w-full rounded-xl bg-white px-4 py-3 text-sm font-medium text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {authLoading
                ? "Please wait..."
                : authMode ===
                  "signin"
                ? "Sign In"
                : "Create Account"}
            </button>

            <div className="mt-5 text-center text-sm text-white/40">

              {authMode ===
              "signin"
                ? "Don't have an account?"
                : "Already have an account?"}

              <button
                onClick={() => {

                  setAuthMode(
                    authMode ===
                    "signin"
                      ? "signup"
                      : "signin"
                  );

                  setAuthMessage("");

                }}
                className="ml-2 text-white underline underline-offset-4 hover:text-white/70"
              >
                {authMode ===
                "signin"
                  ? "Sign Up"
                  : "Sign In"}
              </button>

            </div>

            <p className="mt-5 text-center text-xs leading-5 text-white/25">
              By continuing, you agree
              to use Usekaro AI responsibly.
            </p>

          </div>

        </div>
      )}

    </main>
  );
}