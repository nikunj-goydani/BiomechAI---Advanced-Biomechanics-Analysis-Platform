import { useState, useRef, useEffect } from "react";
import { useAction, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { Bot, User, Send, Brain, Target, Zap, Clock, CheckCircle, AlertTriangle, Info, ArrowRight, Star, TrendingUp, Activity, BarChart3 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "./ui/card";
import { Badge } from "./ui/badge";

interface Message {
  id: string;
  type: 'user' | 'assistant';
  content: string;
  timestamp: number;
  structuredContent?: StructuredContent;
}

interface StructuredContent {
  type: 'text' | 'list' | 'card' | 'tips' | 'analysis' | 'recommendations';
  data: any;
}

export default function BiomechChatbot() {
  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      type: 'assistant',
      content: "Hello! I'm your AI biomechanics expert. I can help you with posture analysis, gait assessment, exercise recommendations, and answer any questions about movement science. How can I assist you today?",
      timestamp: Date.now()
    }
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const chatWithAI = useAction(api.chat.chatWithAI);
  const postureStats = useQuery(api.posture.getPostureStats);
  const gaitStats = useQuery(api.gait.getGaitStats);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSendMessage = async () => {
    if (!inputMessage.trim() || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      type: 'user',
      content: inputMessage,
      timestamp: Date.now()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputMessage('');
    setIsLoading(true);

    try {
      // Prepare context with user's biomechanical data
      const context = {
        postureStats: postureStats || null,
        gaitStats: gaitStats || null,
        userMessage: inputMessage
      };

      const response = await chatWithAI(context);
      
      // Parse structured content from response
      const structuredContent = parseStructuredContent(response);

      const assistantMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: 'assistant',
        content: response,
        timestamp: Date.now(),
        structuredContent: structuredContent || undefined
      };

      setMessages(prev => [...prev, assistantMessage]);
    } catch (error) {
      console.error('Error chatting with AI:', error);
      toast.error("Failed to get response from AI assistant");
      
      const errorMessage: Message = {
        id: (Date.now() + 1).toString(),
        type: 'assistant',
        content: "I apologize, but I'm having trouble connecting right now. Please try again in a moment.",
        timestamp: Date.now()
      };
      
      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  // Parse structured content from AI response
  const parseStructuredContent = (content: string): StructuredContent | null => {
    try {
      // Check for structured content markers
      if (content.includes('```structured')) {
        const structuredMatch = content.match(/```structured\n([\s\S]*?)\n```/);
        if (structuredMatch) {
          return JSON.parse(structuredMatch[1]);
        }
      }
      
      // Auto-detect common patterns and convert to structured content
      if (content.includes('**Tips:**') || content.includes('**Recommendations:**')) {
        return {
          type: 'tips',
          data: {
            title: 'Expert Tips',
            tips: content.split('\n').filter(line => line.trim().startsWith('•') || line.trim().startsWith('-')).map(tip => tip.replace(/^[•\-]\s*/, '').trim())
          }
        };
      }
      
      if (content.includes('**Analysis:**') || content.includes('**Assessment:**')) {
        return {
          type: 'analysis',
          data: {
            title: 'Analysis Results',
            content: content
          }
        };
      }
      
      return null;
    } catch (error) {
      console.error('Error parsing structured content:', error);
      return null;
    }
  };

  // Enhanced text formatting function
  const formatText = (text: string) => {
    // Convert markdown-style formatting to React elements
    const parts = text.split(/(\*\*.*?\*\*|\*.*?\*|`.*?`)/g);
    
    return parts.map((part, index) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return <strong key={index} className="font-semibold text-gray-900 dark:text-white">{part.slice(2, -2)}</strong>;
      } else if (part.startsWith('*') && part.endsWith('*')) {
        return <em key={index} className="italic text-gray-700 dark:text-gray-300">{part.slice(1, -1)}</em>;
      } else if (part.startsWith('`') && part.endsWith('`')) {
        return <code key={index} className="bg-gray-100 dark:bg-gray-700 px-2 py-1 rounded text-sm font-mono">{part.slice(1, -1)}</code>;
      }
      return part;
    });
  };

  // Render structured content components
  const renderStructuredContent = (structuredContent: StructuredContent) => {
    switch (structuredContent.type) {
      case 'tips':
        return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-3 space-y-3"
          >
            <div className="flex items-center space-x-2 mb-3">
              <Zap className="w-5 h-5 text-yellow-500" />
              <h4 className="font-semibold text-gray-900 dark:text-white">{structuredContent.data.title}</h4>
            </div>
            <div className="space-y-2">
              {structuredContent.data.tips.map((tip: string, index: number) => (
                <motion.div
                  key={index}
                  initial={{ opacity: 0, x: -10 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: index * 0.1 }}
                  className="flex items-start space-x-3 p-3 bg-gradient-to-r from-yellow-50 to-orange-50 dark:from-yellow-900/20 dark:to-orange-900/20 rounded-lg border border-yellow-200 dark:border-yellow-700"
                >
                  <CheckCircle className="w-5 h-5 text-green-500 mt-0.5 flex-shrink-0" />
                  <span className="text-sm text-gray-700 dark:text-gray-300">{formatText(tip)}</span>
                </motion.div>
              ))}
            </div>
          </motion.div>
        );

      case 'analysis':
        return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-3"
          >
            <Card className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-900/20 dark:to-indigo-900/20 border-blue-200 dark:border-blue-700">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center space-x-2 text-blue-600 dark:text-blue-400">
                  <BarChart3 className="w-5 h-5" />
                  <span>Analysis Results</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
                  {structuredContent.data.content}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        );

      case 'recommendations':
        return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="mt-3"
          >
            <Card className="bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-900/20 dark:to-emerald-900/20 border-green-200 dark:border-green-700">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center space-x-2 text-green-600 dark:text-green-400">
                  <Target className="w-5 h-5" />
                  <span>Recommendations</span>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-3">
                  {structuredContent.data.recommendations.map((rec: any, index: number) => (
                    <motion.div
                      key={index}
                      initial={{ opacity: 0, x: -10 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: index * 0.1 }}
                      className="flex items-start space-x-3 p-3 bg-white/60 dark:bg-gray-800/60 rounded-lg"
                    >
                      <div className="w-6 h-6 rounded-full bg-green-500 flex items-center justify-center flex-shrink-0 mt-0.5">
                        <span className="text-xs font-bold text-white">{index + 1}</span>
                      </div>
                      <div>
                        <h5 className="font-medium text-gray-900 dark:text-white mb-1">{rec.title}</h5>
                        <p className="text-sm text-gray-600 dark:text-gray-400">{rec.description}</p>
                        {rec.priority && (
                          <Badge variant={rec.priority === 'high' ? 'destructive' : rec.priority === 'medium' ? 'default' : 'secondary'} className="mt-2">
                            {rec.priority} priority
                          </Badge>
                        )}
                      </div>
                    </motion.div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </motion.div>
        );

      default:
        return null;
    }
  };


  return (
    <div className="max-w-4xl mx-auto space-y-4">
      <div className="space-y-1">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg border border-theme-border/60 overflow-hidden bg-theme-tertiary">
            <img src="/logo.png" alt="BiomechAI" className="w-full h-full object-cover" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-theme-text">AI Biomechanics Assistant</h2>
            <p className="text-xs text-theme-text-secondary">Posture, gait, and movement advice</p>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-theme-border/60 bg-theme-secondary/40 overflow-hidden transition-colors duration-200">
        <div className="h-[420px] overflow-y-auto p-4 space-y-3">
          <AnimatePresence>
            {messages.map((message, index) => (
              <motion.div
              key={message.id}
                initial={{ opacity: 0, y: 20, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -20, scale: 0.95 }}
                transition={{ duration: 0.3, delay: index * 0.1 }}
              className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'}`}
            >
                <div
                  className={`max-w-2xl lg:max-w-4xl px-4 py-3 rounded-xl ${
                    message.type === 'user'
                      ? 'bg-[#38bdf8] text-[#0d1117]'
                      : 'bg-theme-tertiary/80 text-theme-text border border-theme-border/60'
                  }`}
                >
                  <div className="flex items-start space-x-3">
                    <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                      message.type === 'user' ? 'bg-black/20' : 'bg-[#38bdf8]/20'
                    }`}>
                      {message.type === 'user' ? (
                        <User className="w-4 h-4 text-white" />
                      ) : (
                        <Bot className="w-4 h-4 text-white" />
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium mb-1">
                        {message.type === 'user' ? 'You' : 'AI Assistant'}
                      </div>
                      <div className="text-sm whitespace-pre-wrap leading-relaxed">
                        {formatText(message.content)}
                      </div>
                      {message.structuredContent && (
                        <div className="mt-3">
                          {renderStructuredContent(message.structuredContent)}
                        </div>
                      )}
                      <div className="flex items-center mt-2 text-xs opacity-70">
                        <Clock className="w-3 h-3 mr-1" />
                      {new Date(message.timestamp).toLocaleTimeString()}
                  </div>
                </div>
              </div>
            </div>
              </motion.div>
          ))}
          </AnimatePresence>
          
          {isLoading && (
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex justify-start"
            >
              <div className="max-w-2xl lg:max-w-4xl bg-gradient-to-r from-gray-50 to-gray-100 dark:from-gray-700 dark:to-gray-800 rounded-2xl px-4 py-3 shadow-sm border border-gray-200 dark:border-gray-600">
                <div className="flex items-center space-x-3">
                  <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-r from-blue-500 to-purple-600 flex items-center justify-center">
                    <Bot className="w-4 h-4 text-white" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium mb-1">AI Assistant</div>
                <div className="flex items-center space-x-2">
                  <div className="flex space-x-1">
                        <motion.div
                          className="w-2 h-2 bg-blue-500 rounded-full"
                          animate={{ scale: [1, 1.2, 1] }}
                          transition={{ duration: 0.6, repeat: Infinity, delay: 0 }}
                        />
                        <motion.div
                          className="w-2 h-2 bg-blue-500 rounded-full"
                          animate={{ scale: [1, 1.2, 1] }}
                          transition={{ duration: 0.6, repeat: Infinity, delay: 0.2 }}
                        />
                        <motion.div
                          className="w-2 h-2 bg-blue-500 rounded-full"
                          animate={{ scale: [1, 1.2, 1] }}
                          transition={{ duration: 0.6, repeat: Infinity, delay: 0.4 }}
                        />
                      </div>
                      <span className="text-xs text-gray-500 dark:text-gray-400">Thinking...</span>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
          
          <div ref={messagesEndRef} />
        </div>


        {/* Quick Actions */}
        <div className="px-4 py-2 border-t border-theme-border/60">
          <div className="flex flex-wrap gap-2 mb-3">
            <span className="text-xs text-theme-text-secondary font-medium">Quick:</span>
            {["How can I improve my posture?", "What causes back pain?", "Best exercises for posture?", "Gait analysis tips"].map((q, i) => (
              <motion.button
                key={i}
                onClick={() => setInputMessage(q)}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                className="px-3 py-1.5 text-xs bg-theme-tertiary text-theme-text rounded-lg hover:bg-theme-border flex-1 hover:bg-opacity-40 border border-theme-border/40 transition-colors duration-200"
              >
                {q}
              </motion.button>
            ))}
          </div>
        </div>

        <div className="p-4 border-t border-theme-border/60">
          <div className="flex space-x-4">
            <div className="flex-1 relative">
            <textarea
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              onKeyPress={handleKeyPress}
              placeholder="Ask about posture, gait, or biomechanics..."
              className="w-full px-4 py-3 rounded-xl bg-theme-tertiary border border-theme-border/60 text-theme-text placeholder-theme-text-muted focus:outline-none focus:ring-1 focus:ring-[#38bdf8] focus:border-[#38bdf8] resize-none transition-colors duration-200"
              rows={2}
              disabled={isLoading}
            />
              {inputMessage.trim() && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="absolute bottom-2 right-2 text-xs text-gray-400"
                >
                  Press Enter to send
                </motion.div>
              )}
            </div>
            <motion.button
              onClick={handleSendMessage}
              disabled={!inputMessage.trim() || isLoading}
              whileHover={{ scale: 1.02 }}
              whileTap={{ scale: 0.98 }}
              className="px-6 py-3 bg-[#38bdf8] text-[#0d1117] rounded-xl hover:bg-[#38bdf8]/90 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 font-medium"
            >
              <Send className="w-4 h-4" />
              <span className="font-medium">Send</span>
            </motion.button>
          </div>
        </div>
      </div>

    </div>
  );
}
