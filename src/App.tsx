import { Toaster } from "sonner";
import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import Navigation from "./components/Navigation";
import Dashboard from "./components/Dashboard";
import PostureMonitor from "./components/PostureMonitor";
import GaitAnalyzer from "./components/GaitAnalyzer";
import Reports from "./components/Reports";
import BiomechChatbot from "./components/BiomechChatbot";

const pageVariants = {
  initial: { opacity: 0, y: 12 },
  in: { opacity: 1, y: 0 },
  out: { opacity: 0, y: -12 }
};

const pageTransition: any = {
  duration: 0.25,
  ease: [0.25, 0.46, 0.45, 0.94]
};

export default function App() {
  const [activeTab, setActiveTab] = useState("dashboard");

  const renderActiveComponent = () => {
    switch (activeTab) {
      case "dashboard":
        return <Dashboard onNavigate={setActiveTab} />;
      case "posture":
        return <PostureMonitor />;
      case "gait":
        return <GaitAnalyzer />;
      case "chat":
        return <BiomechChatbot />;
      case "reports":
        return <Reports />;
      default:
        return <Dashboard />;
    }
  };

  return (
    <div className="min-h-screen bg-theme-primary text-theme-text transition-colors duration-200">
      <Navigation activeTab={activeTab} onTabChange={setActiveTab} />
      
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <AnimatePresence mode="wait">
          <motion.div
            key={activeTab}
            initial="initial"
            animate="in"
            exit="out"
            variants={pageVariants}
            transition={pageTransition}
          >
            {renderActiveComponent()}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="border-t border-theme-border/60 py-6 mt-12 bg-theme-secondary/50 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-theme-text-secondary text-sm mb-1">
              © 2025 BiomechAI. Advanced AI-powered biomechanical analysis.
            </p>
            <p className="text-xs text-theme-text-muted">
              MediaPipe AI • Real-time Analysis • Professional Grade
            </p>
          </div>
        </div>
      </footer>
      
      <Toaster 
        position="top-right" 
        toastOptions={{
          style: {
            background: 'var(--bg-tertiary)',
            border: '1px solid var(--border-subtle)',
            color: 'var(--text-primary)',
          },
        }}
      />
    </div>
  );
}
