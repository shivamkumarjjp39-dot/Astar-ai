import { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "motion/react";
import { Send, User, Sparkles, Loader2, Info, LogOut, LogIn, Image as ImageIcon, Video, Music, Play, Pause, Download, ExternalLink, Crown, Zap, CheckCircle2 } from "lucide-react";
import { auth, loginWithGoogle, logout, db } from "./lib/firebase";
import { onAuthStateChanged, User as FirebaseUser } from "firebase/auth";
import { 
  collection, 
  addDoc, 
  query, 
  where, 
  orderBy, 
  onSnapshot, 
  serverTimestamp,
  getDocs,
  setDoc,
  doc
} from "firebase/firestore";

enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

interface Message {
  role: "user" | "ai";
  content: string;
  timestamp?: any;
  toolCall?: {
    name: string;
    args: any;
    result?: string;
    status: 'loading' | 'success' | 'error';
    operationName?: string;
  };
}

function MediaContainer({ toolCall }: { toolCall: NonNullable<Message['toolCall']> }) {
  const [videoStatus, setVideoStatus] = useState<'idle' | 'polling' | 'ready'>('idle');
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  useEffect(() => {
    if (toolCall.name === 'generateVideo' && toolCall.operationName && toolCall.status === 'success') {
      const pollVideo = async () => {
        setVideoStatus('polling');
        try {
          let done = false;
          while (!done) {
            const res = await fetch("/api/video-status", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ operationName: toolCall.operationName }),
            });
            const data = await res.json();
            done = data.done;
            if (!done) await new Promise(r => setTimeout(r, 5000));
          }
          setVideoUrl(`/api/video-download?operationName=${encodeURIComponent(toolCall.operationName!)}`);
          setVideoStatus('ready');
        } catch (e) {
          console.error("Video polling failed", e);
        }
      };
      pollVideo();
    }

    if (toolCall.name === 'generateMusic' && toolCall.result) {
      // Result is base64 for music
      try {
        const data = JSON.parse(toolCall.result);
        const binary = atob(data.audioData);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
        setAudioUrl(URL.createObjectURL(blob));
      } catch (e) {
        console.error("Audio processing failed", e);
      }
    }
  }, [toolCall]);

  if (toolCall.status === 'loading') {
    return (
      <div className="mt-3 p-4 bg-white/5 rounded-xl border border-white/10 flex items-center gap-3">
        <Loader2 className="w-5 h-5 animate-spin text-purple-500" />
        <span className="text-xs text-gray-400 capitalize">Generating {toolCall.name.replace('generate', '')}...</span>
      </div>
    );
  }

  if (toolCall.status === 'error') {
    return (
      <div className="mt-3 p-3 bg-red-500/10 border border-red-500/20 rounded-xl flex items-center gap-2 text-red-400 text-[10px]">
        <Info className="w-4 h-4 shrink-0" />
        <span className="flex-1">
          {toolCall.result || `Failed to generate ${toolCall.name.replace('generate', '')}`}
        </span>
      </div>
    );
  }

  return (
    <div className="mt-3 rounded-xl overflow-hidden border border-white/10 shadow-2xl shadow-black/50">
      {toolCall.name === 'generateImage' && toolCall.result && (
        <img 
          src={toolCall.result} 
          alt={toolCall.args.prompt} 
          className="w-full h-auto object-cover max-h-[400px]"
          referrerPolicy="no-referrer"
        />
      )}

      {toolCall.name === 'generateVideo' && (
        <div className="bg-black/40 p-4 flex flex-col items-center justify-center min-h-[150px]">
          {videoStatus === 'polling' ? (
            <div className="flex flex-col items-center gap-3">
              <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
              <p className="text-[10px] text-gray-500 uppercase tracking-widest font-bold">Rendering Scene... (Wait 1-2 mins)</p>
            </div>
          ) : videoUrl ? (
            <video src={videoUrl} controls className="w-full h-auto rounded-lg" />
          ) : (
            <div className="text-center">
              <Video className="w-8 h-8 text-white/20 mx-auto mb-2" />
              <p className="text-[10px] text-gray-400">Video Request Sent</p>
            </div>
          )}
        </div>
      )}

      {toolCall.name === 'generateMusic' && audioUrl && (
        <div className="bg-white/5 p-4 flex items-center gap-4">
          <div className="w-10 h-10 bg-purple-500/20 rounded-full flex items-center justify-center">
            <Music className="w-5 h-5 text-purple-400" />
          </div>
          <audio src={audioUrl} controls className="flex-1 h-8 opacity-80" />
        </div>
      )}

      <div className="bg-white/5 px-4 py-2 flex justify-between items-center text-[10px] text-gray-500 font-mono">
        <div className="flex items-center gap-1.5 ">
          {toolCall.name === 'generateImage' && <ImageIcon className="w-3 h-3" />}
          {toolCall.name === 'generateVideo' && <Video className="w-3 h-3" />}
          {toolCall.name === 'generateMusic' && <Music className="w-3 h-3" />}
          <span>{toolCall.name.toUpperCase()}</span>
        </div>
        <button onClick={() => window.open(toolCall.result || '#')} className="hover:text-white transition-colors">
          <ExternalLink className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

interface UserProfile {
  isPro: boolean;
  displayName: string;
}

export default function App() {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showUpgrade, setShowUpgrade] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const handleLogin = async () => {
    setAuthError(null);
    try {
      await loginWithGoogle();
    } catch (error: any) {
      if (error.code === 'auth/popup-closed-by-user') {
        setAuthError("Login window was closed. Please try again.");
      } else {
        setAuthError(error.message || "Login failed.");
      }
    }
  };

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (u) => {
      setUser(u);
      if (!u) {
        setUserProfile(null);
        setIsAuthenticating(false);
      }
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return;

    // Listen to user profile
    const unsubProfile = onSnapshot(doc(db, "users", user.uid), (snapshot) => {
      if (snapshot.exists()) {
        setUserProfile(snapshot.data() as UserProfile);
      } else {
        // Initialize basic profile
        setDoc(doc(db, "users", user.uid), {
          isPro: false,
          displayName: user.displayName || "User",
          email: user.email
        });
      }
      setIsAuthenticating(false);
    });

    // Listen to messages
    const q = query(
      collection(db, "messages"),
      where("userId", "==", user.uid),
      orderBy("timestamp", "asc")
    );

    const unsubMessages = onSnapshot(q, (snapshot) => {
      const msgs = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      })) as any[];

      if (msgs.length === 0) {
        setMessages([{ role: "ai", content: `Namaste ${user.displayName || "User"}! Main Astra AI hoon. Shivam Kumar ne mujhe aapki madad ke liye banaya hai. Main aapke liye kya kar sakta hoon?` }]);
      } else {
        setMessages(msgs.map(m => ({ 
          role: m.role, 
          content: m.text || m.content,
          toolCall: m.toolCall 
        })));
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, "messages");
    });

    return () => {
      unsubProfile();
      unsubMessages();
    };
  }, [user]);

  const handleUpgrade = async () => {
    if (!user) return;
    try {
      await setDoc(doc(db, "users", user.uid), {
        isPro: true,
        displayName: user.displayName,
        email: user.email
      }, { merge: true });
      setShowUpgrade(false);
    } catch (e) {
      console.error("Upgrade failed", e);
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  const saveMessage = async (role: "user" | "ai", text: string) => {
    if (!user) return;
    try {
      await addDoc(collection(db, "messages"), {
        userId: user.uid,
        text,
        role,
        timestamp: serverTimestamp()
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, "messages");
    }
  };

  const handleSend = async () => {
    if (!input.trim() || isLoading || !user) return;

    const text = input;
    setInput("");
    setIsLoading(true);

    // Save user message
    await saveMessage("user", text);

    // Prepare history for API
    const contextHistory = messages
      .filter(m => m.timestamp) // Only send persisted messages to ensure sync
      .slice(-10) // Send last 10 messages for context
      .map(m => ({
        role: m.role === "user" ? "user" : "model",
        parts: [{ text: m.content }]
      }));

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ 
          message: text,
          history: contextHistory
        }),
      });

      if (!response.ok) throw new Error("API call failed");

      const data = await response.json();
      
      let toolCallData = null;
      if (data.toolCalls && data.toolCalls.length > 0) {
        const call = data.toolCalls[0];
        
        // Gate media tools for Pro users only
        if (['generateImage', 'generateVideo', 'generateMusic'].includes(call.name) && !userProfile?.isPro) {
          await saveMessage("ai", "Astra Pro Membership ki zaroorat hai premium media generate karne ke liye. Shivam Kumar ne mere advanced features ko Pro users ke liye rakha hai.");
          setShowUpgrade(true);
          return;
        }

        toolCallData = {
          name: call.name,
          args: call.args,
          status: 'loading' as const
        };
      }

      // Save AI message (with text from AI if present)
      const aiMessageId = await addDoc(collection(db, "messages"), {
        userId: user.uid,
        text: data.text || `Starting ${toolCallData?.name.replace('generate', '')}...`,
        role: "ai",
        toolCall: toolCallData,
        timestamp: serverTimestamp()
      });

      // Execute tool call if requested
      if (toolCallData) {
        try {
          const endpoint = `/api/${toolCallData.name.replace(/[A-Z]/g, m => "-" + m.toLowerCase())}`;
          const mediaRes = await fetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(toolCallData.args),
          });

          if (!mediaRes.ok) {
            const errorText = await mediaRes.text();
            let errorMessage = "Media generation failed";
            try {
              const errorData = JSON.parse(errorText);
              errorMessage = errorData.error || errorMessage;
            } catch {
              errorMessage = errorText || errorMessage;
            }
            throw new Error(errorMessage);
          }
          const mediaData = await mediaRes.json();
          
          let result = null;
          let operationName = null;
          
          if (toolCallData.name === 'generateImage') result = mediaData.imageUrl;
          if (toolCallData.name === 'generateVideo') operationName = mediaData.operationName;
          if (toolCallData.name === 'generateMusic') result = JSON.stringify(mediaData);

          // Update message in Firestore with result
          const { doc, updateDoc } = await import("firebase/firestore");
          await updateDoc(doc(db, "messages", aiMessageId.id), {
            "toolCall.status": "success",
            "toolCall.result": result,
            "toolCall.operationName": operationName
          });

        } catch (e: any) {
          console.error("Tool execution failed", e);
          const { doc, updateDoc } = await import("firebase/firestore");
          await updateDoc(doc(db, "messages", aiMessageId.id), {
            "toolCall.status": "error",
            "toolCall.result": e.message || "Unknown error"
          });
        }
      }

    } catch (error) {
      console.error("Chat error:", error);
      await saveMessage("ai", "Maaf kijiye, kuch galat ho gaya. Kripya koshish karein.");
    } finally {
      setIsLoading(false);
    }
  };

  if (isAuthenticating) {
    return (
      <div className="h-screen bg-[#050505] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-purple-500" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-screen bg-[#050505] text-white font-sans selection:bg-purple-500/30">
      {/* Background Glow */}
      <div className="fixed inset-0 overflow-hidden pointer-events-none">
        <div className={`absolute top-[-10%] left-[-10%] w-[40%] h-[40%] ${userProfile?.isPro ? 'bg-amber-500/20' : 'bg-purple-900/20'} blur-[120px] rounded-full transition-colors duration-1000`} />
        <div className={`absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] ${userProfile?.isPro ? 'bg-orange-900/20' : 'bg-blue-900/20'} blur-[120px] rounded-full transition-colors duration-1000`} />
      </div>

      {/* Header */}
      <header className="px-6 py-4 border-b border-white/10 flex justify-between items-center backdrop-blur-md sticky top-0 z-50">
        <div className="flex items-center gap-3">
          <div className={`w-10 h-10 ${userProfile?.isPro ? 'bg-gradient-to-br from-amber-400 to-orange-600' : 'bg-gradient-to-br from-purple-600 to-blue-600'} rounded-xl flex items-center justify-center shadow-lg transition-all duration-500 ${userProfile?.isPro ? 'shadow-amber-500/30' : 'shadow-purple-500/20'}`}>
            {userProfile?.isPro ? <Crown className="w-6 h-6 text-black" /> : <Sparkles className="w-6 h-6 text-white" />}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-gray-400 bg-clip-text text-transparent">
                Astra AI
              </h1>
              {userProfile?.isPro && (
                <span className="px-2 py-0.5 bg-amber-400 text-black text-[9px] font-black uppercase rounded flex items-center gap-1 animate-pulse">
                  <Zap className="w-2 h-2 fill-current" /> PRO
                </span>
              )}
            </div>
            <p className="text-[10px] uppercase tracking-[0.2em] text-gray-500 font-medium">
              By NexVerse
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          {user && !userProfile?.isPro && (
            <button 
              onClick={() => setShowUpgrade(true)}
              className="hidden sm:flex items-center gap-2 px-4 py-1.5 bg-amber-400 hover:bg-amber-500 text-black rounded-lg font-bold text-xs transition-transform hover:scale-105"
            >
              <Zap className="w-3 h-3 fill-current" /> GO PRO
            </button>
          )}
          <div className="flex items-center gap-2">
            {user ? (
              <button 
                onClick={() => logout()}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-white/5 transition-colors text-gray-400 text-sm"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            ) : (
              <button 
                onClick={handleLogin}
                className="flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-lg hover:bg-white/20 transition-colors text-white text-sm"
              >
                <LogIn className="w-4 h-4" />
                <span>Login</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Container */}
      <div className="flex-1 overflow-hidden flex relative">
        {/* Upgrade Modal */}
        <AnimatePresence>
          {showUpgrade && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-lg bg-black/60"
            >
              <motion.div 
                initial={{ scale: 0.9, y: 20 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.9, y: 20 }}
                className="bg-zinc-900 border border-amber-400/30 w-full max-w-md rounded-3xl p-8 shadow-2xl shadow-amber-500/10"
              >
                <div className="w-16 h-16 bg-amber-400 rounded-2xl flex items-center justify-center mb-6 shadow-lg shadow-amber-500/30">
                  <Crown className="w-10 h-10 text-black" />
                </div>
                <h2 className="text-3xl font-black mb-2 bg-gradient-to-r from-amber-200 to-amber-500 bg-clip-text text-transparent">Unlock NexVerse Pro</h2>
                <p className="text-gray-400 text-sm mb-6 leading-relaxed">
                  Shivam Kumar presents Astra Pro. Unlimited AI Image, Video and Music generation. High-speed responses and exclusive access.
                </p>
                <div className="space-y-3 mb-8">
                  {[
                    "AI Image Generation (Imagen 3)",
                    "Cinematic Video (Veo)",
                    "Studio Quality Music (Lyria)",
                    "Priority Access (No Waiting)",
                    "Advanced Intelligence (Gemini 2.5 Pro)"
                  ].map((feat, i) => (
                    <div key={i} className="flex items-center gap-3 text-sm text-gray-300">
                      <CheckCircle2 className="w-4 h-4 text-amber-500" />
                      {feat}
                    </div>
                  ))}
                </div>
                <div className="flex flex-col gap-3">
                  <button 
                    onClick={handleUpgrade}
                    className="w-full py-4 bg-amber-400 hover:bg-amber-500 text-black font-black uppercase tracking-widest rounded-2xl transition-all hover:scale-105 active:scale-95 shadow-xl shadow-amber-500/20"
                  >
                    Upgrade Now - Free Demo
                  </button>
                  <button 
                    onClick={() => setShowUpgrade(false)}
                    className="w-full py-2 text-gray-500 text-xs font-bold hover:text-white transition-colors"
                  >
                    MAYBE LATER
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Chat Area */}
        <main className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 scrollbar-thin scrollbar-thumb-white/10">
          <AnimatePresence initial={false}>
            {messages.map((msg, i) => (
              <motion.div
                key={i}
                initial={{ opacity: 0, y: 10, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.2 }}
                className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[85%] md:max-w-[70%] px-5 py-3 rounded-2xl shadow-sm text-sm leading-relaxed ${
                    msg.role === "user"
                      ? `${userProfile?.isPro ? 'bg-gradient-to-br from-amber-500 to-orange-600' : 'bg-gradient-to-br from-purple-600 to-purple-700'} text-white rounded-br-none`
                      : "bg-white/5 text-gray-200 border border-white/10 rounded-bl-none backdrop-blur-sm"
                  }`}
                >
                  {msg.content}
                  {msg.toolCall && <MediaContainer toolCall={msg.toolCall} />}
                </div>
              </motion.div>
            ))}
          </AnimatePresence>
          
          {isLoading && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="flex justify-start"
            >
              <div className="bg-white/5 px-4 py-3 rounded-2xl flex items-center gap-2 border border-white/10">
                <Loader2 className="w-4 h-4 animate-spin text-purple-500" />
                <span className="text-xs text-gray-400 font-mono">Thinking...</span>
              </div>
            </motion.div>
          )}
          <div ref={messagesEndRef} />
        </main>
      </div>

      {/* Input Area */}
      <footer className="p-4 md:p-6 border-t border-white/10 bg-[#050505]/80 backdrop-blur-xl">
        {!user ? (
          <div className="max-w-4xl mx-auto flex flex-col items-center gap-4">
            {authError && (
              <motion.div 
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
                className="px-4 py-2 bg-red-500/10 border border-red-500/20 text-red-400 text-xs rounded-lg flex items-center gap-2"
              >
                <Info className="w-4 h-4" />
                {authError}
              </motion.div>
            )}
            <p className="text-gray-400 text-sm">Prerana ke liye login karein</p>
            <button
              onClick={handleLogin}
              className="px-8 py-3 bg-gradient-to-r from-purple-600 to-blue-600 rounded-xl font-bold flex items-center gap-2 hover:scale-105 transition-transform"
            >
              <LogIn className="w-5 h-5" />
              Continue with Google
            </button>
          </div>
        ) : (
          <div className="max-w-4xl mx-auto relative group">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSend()}
              placeholder="Astra se apna sawal puchein..."
              disabled={isLoading}
              className="w-full bg-white/5 border border-white/10 rounded-2xl px-6 py-4 pr-16 focus:outline-none focus:ring-2 focus:ring-purple-500/50 focus:border-purple-500/50 transition-all placeholder:text-gray-600 text-sm disabled:opacity-50"
            />
            <button
              onClick={handleSend}
              disabled={!input.trim() || isLoading}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-2 bg-gradient-to-r from-purple-600 to-blue-600 rounded-xl hover:scale-105 active:scale-95 disabled:opacity-50 disabled:scale-100 transition-all shadow-lg shadow-purple-500/20"
            >
              <Send className="w-5 h-5 text-white" />
            </button>
          </div>
        )}
        <p className="text-center text-[10px] text-gray-600 mt-4 uppercase tracking-widest font-medium">
          Astra AI created by Shivam Kumar. Powered by Gemini.
        </p>
      </footer>
    </div>
  );
}

