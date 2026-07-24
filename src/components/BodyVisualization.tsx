import { motion } from "framer-motion";

interface BodyVisualizationProps {
  postureScore?: number;
  gaitSymmetry?: number;
  spineAlignment?: number;
  balance?: number;
  size?: number;
}

export default function BodyVisualization({
  postureScore = 0,
  gaitSymmetry = 0,
  spineAlignment = 0,
  balance = 50,
  size = 200,
}: BodyVisualizationProps) {
  const getStatusColor = (score: number, type: "posture" | "gait" | "spine" | "balance") => {
    const threshold = type === "balance" ? { good: 45, warning: 35 } : { good: 80, warning: 60 };
    if (type === "balance") {
      const deviation = Math.abs(score - 50);
      if (deviation < 5) return "#22c55e";
      if (deviation < 10) return "#eab308";
      return "#ef4444";
    }
    if (score >= threshold.good) return "#22c55e";
    if (score >= threshold.warning) return "#eab308";
    return "#ef4444";
  };

  const spineColor = getStatusColor(spineAlignment, "spine");
  const postureColor = getStatusColor(postureScore, "posture");

  return (
    <motion.div
      className="relative flex items-center justify-center"
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.4 }}
    >
      <svg
        width={size}
        height={size * 1.4}
        viewBox="0 0 200 280"
        className="overflow-visible"
      >
        {/* Head */}
        <motion.circle
          cx="100"
          cy="35"
          r="22"
          fill="none"
          stroke={postureColor}
          strokeWidth="2.5"
          initial={{ pathLength: 0 }}
          animate={{ pathLength: 1 }}
          transition={{ duration: 0.6 }}
        />
        
        {/* Neck */}
        <line
          x1="100"
          y1="57"
          x2="100"
          y2="85"
          stroke={spineColor}
          strokeWidth="3"
          strokeLinecap="round"
        />
        
        {/* Shoulders */}
        <line
          x1="65"
          y1="85"
          x2="135"
          y2="85"
          stroke="#38bdf8"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        
        {/* Spine */}
        <line
          x1="100"
          y1="85"
          x2="100"
          y2="180"
          stroke={spineColor}
          strokeWidth="4"
          strokeLinecap="round"
        />
        
        {/* Arms */}
        <line x1="65" y1="85" x2="45" y2="130" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        <line x1="135" y1="85" x2="155" y2="130" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" />
        
        {/* Hips */}
        <line x1="75" y1="180" x2="125" y2="180" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
        
        {/* Legs */}
        <line x1="75" y1="180" x2="70" y2="260" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
        <line x1="125" y1="180" x2="130" y2="260" stroke="#2dd4bf" strokeWidth="2.5" strokeLinecap="round" />
        
        {/* Joint markers */}
        <circle cx="100" cy="35" r="4" fill={postureColor} />
        <circle cx="100" cy="85" r="3" fill="#38bdf8" />
        <circle cx="65" cy="85" r="3" fill="#38bdf8" />
        <circle cx="135" cy="85" r="3" fill="#38bdf8" />
        <circle cx="100" cy="180" r="3" fill="#2dd4bf" />
        <circle cx="75" cy="180" r="3" fill="#2dd4bf" />
        <circle cx="125" cy="180" r="3" fill="#2dd4bf" />
      </svg>
      
      {/* Score overlay */}
      <motion.div
        className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-xs font-medium"
        style={{
          backgroundColor: `${postureColor}20`,
          color: postureColor,
          border: `1px solid ${postureColor}40`,
        }}
        animate={{ scale: [1, 1.02, 1] }}
        transition={{ duration: 2, repeat: Infinity }}
      >
        {postureScore > 0 ? `${Math.round(postureScore)}%` : "—"}
      </motion.div>
    </motion.div>
  );
}
