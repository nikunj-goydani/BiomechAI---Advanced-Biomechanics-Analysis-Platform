import { motion } from "framer-motion";
import { Activity, Target, Footprints, Scale, Camera, BarChart3, Zap, ChevronRight } from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";
import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Area,
  AreaChart,
} from "recharts";
import BodyVisualization from "./BodyVisualization";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: {
    opacity: 1,
    transition: { staggerChildren: 0.06, delayChildren: 0.1 }
  }
};

const itemVariants = {
  hidden: { opacity: 0, y: 16 },
  visible: { opacity: 1, y: 0 }
};

interface DashboardProps {
  onNavigate?: (tab: string) => void;
}

export default function Dashboard({ onNavigate }: DashboardProps) {
  const postureSessions = useQuery(api.posture.getPostureHistory, { limit: 50 }) || [];
  const gaitSessions = useQuery(api.gait.getGaitHistory, { limit: 50 }) || [];

  const totalSessions = postureSessions.length + gaitSessions.length;

  const postureStats = {
    totalSessions: postureSessions.length,
    averageScore: postureSessions.length > 0
      ? postureSessions.reduce((sum: number, session: any) => sum + (session.postureScore || 0), 0) / postureSessions.length
      : 0,
    averageForwardHead: postureSessions.length > 0
      ? postureSessions.reduce((sum: number, session: any) => sum + session.forwardHeadAngle, 0) / postureSessions.length
      : 0,
    averageShoulderTilt: postureSessions.length > 0
      ? postureSessions.reduce((sum: number, session: any) => sum + Math.abs(session.shoulderTilt), 0) / postureSessions.length
      : 0
  };

  const gaitStats = {
    totalSessions: gaitSessions.length,
    averageSymmetry: gaitSessions.length > 0
      ? gaitSessions.reduce((sum: number, session: any) => sum + session.symmetryScore, 0) / gaitSessions.length
      : 0,
    averageCadence: gaitSessions.length > 0
      ? gaitSessions.reduce((sum: number, session: any) => sum + session.cadence, 0) / gaitSessions.length
      : 0,
    averageStrideLength: gaitSessions.length > 0
      ? gaitSessions.reduce((sum: number, session: any) => sum + (session.strideLength || 0), 0) / gaitSessions.length
      : 0
  };

  const spineAlignment = postureSessions.length > 0
    ? postureSessions.reduce((sum: number, session: any) => sum + (session.spineAlignment || 85), 0) / postureSessions.length
    : 0;

  const balanceScore = gaitSessions.length > 0
    ? gaitSessions.reduce((sum: number, session: any) => sum + (session.leftRightBalance || 50), 0) / gaitSessions.length
    : 50;

  const hasNoData = totalSessions === 0;

  const postureTrendData = postureSessions
    .slice(-14)
    .reverse()
    .map((s: any, i: number) => ({
      session: `S${i + 1}`,
      score: Math.round(s.postureScore || 0),
      date: new Date(s.timestamp).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    }));

  const getStatusColor = (value: number, type: "score" | "symmetry") => {
    const threshold = type === "score" ? { good: 80, warn: 60 } : { good: 90, warn: 80 };
    if (value >= threshold.good) return "text-emerald-400";
    if (value >= threshold.warn) return "text-amber-400";
    return "text-red-400";
  };

  const StatusIndicator = ({ value, label, icon: Icon, type }: {
    value: number;
    label: string;
    icon: any;
    type: "score" | "symmetry";
  }) => {
    const color = value >= (type === "score" ? 80 : 90) ? "emerald" : value >= (type === "score" ? 60 : 80) ? "amber" : "red";
    return (
      <motion.div
        variants={itemVariants}
        className="flex items-center gap-4 p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/60 backdrop-blur-sm transition-colors duration-200"
        whileHover={{ scale: 1.02, borderColor: "var(--border-accent)" }}
        transition={{ type: "spring", stiffness: 300 }}
      >
        <div className={cn(
          "w-10 h-10 rounded-lg flex items-center justify-center",
          color === "emerald" && "bg-emerald-500/20 text-emerald-400",
          color === "amber" && "bg-amber-500/20 text-amber-400",
          color === "red" && "bg-red-500/20 text-red-400"
        )}>
          <Icon className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-theme-text-secondary uppercase tracking-wider">{label}</p>
          <p className={cn("text-xl font-semibold tabular-nums", getStatusColor(value, type))}>
            {type === "symmetry" ? `${value.toFixed(1)}%` : `${value.toFixed(1)}/100`}
          </p>
        </div>
      </motion.div>
    );
  };

  return (
    <motion.div
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      className="space-y-8"
    >
      {/* Header */}
      <motion.div variants={itemVariants} className="space-y-2">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-theme-tertiary border border-theme-border/60 flex items-center justify-center">
            <img src="/logo.png" alt="BiomechAI" className="w-8 h-8 object-contain" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-theme-text">BiomechAI</h1>
            <p className="text-sm text-theme-text-secondary">Biomechanical Analysis Platform</p>
          </div>
        </div>
      </motion.div>

      {/* Body Status Overview */}
      <motion.section variants={itemVariants} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Central Body Visualization */}
        <motion.div
          variants={itemVariants}
          className="lg:col-span-1 flex flex-col items-center justify-center p-6 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm min-h-[280px] transition-colors duration-200"
          whileHover={{ borderColor: "var(--border-accent)" }}
        >
          <p className="text-xs font-medium text-theme-text-secondary uppercase tracking-wider mb-4">Body Status</p>
          <BodyVisualization
            postureScore={postureStats.averageScore}
            gaitSymmetry={gaitStats.averageSymmetry}
            spineAlignment={spineAlignment || 85}
            balance={balanceScore}
          />
        </motion.div>

        {/* Status Metrics */}
        <div className="lg:col-span-2 grid grid-cols-2 gap-4">
          <StatusIndicator
            value={postureStats.averageScore || 0}
            label="Posture Score"
            icon={Target}
            type="score"
          />
          <StatusIndicator
            value={gaitStats.averageSymmetry || 0}
            label="Gait Symmetry"
            icon={Footprints}
            type="symmetry"
          />
          <StatusIndicator
            value={spineAlignment || 85}
            label="Spine Alignment"
            icon={Activity}
            type="symmetry"
          />
          <StatusIndicator
            value={balanceScore}
            label="Balance"
            icon={Scale}
            type="symmetry"
          />
        </div>
      </motion.section>

      {/* Posture Score Timeline */}
      {postureTrendData.length > 0 && (
        <motion.section variants={itemVariants}>
          <div className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm transition-colors duration-200">
            <h3 className="text-sm font-semibold text-theme-text mb-4 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#38bdf8]" />
              Posture Score Trend
            </h3>
            <div className="h-[180px]">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={postureTrendData}>
                  <defs>
                    <linearGradient id="scoreGradient" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#38bdf8" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#38bdf8" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#30363d" opacity={0.5} />
                  <XAxis dataKey="date" stroke="#8b949e" fontSize={11} tickLine={false} />
                  <YAxis domain={[0, 100]} stroke="#8b949e" fontSize={11} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      background: "var(--bg-tertiary)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "8px",
                    }}
                    labelStyle={{ color: "var(--text-primary)" }}
                  />
                  <Area
                    type="monotone"
                    dataKey="score"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    fill="url(#scoreGradient)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </motion.section>
      )}

      {/* Getting Started - Show when no data */}
      {hasNoData && (
        <motion.div
          variants={itemVariants}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-8 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm transition-colors duration-200"
        >
          <div className="text-center space-y-6">
            <div className="w-16 h-16 mx-auto rounded-2xl bg-[#38bdf8]/20 flex items-center justify-center">
              <Zap className="w-8 h-8 text-[#38bdf8]" />
            </div>
            <div>
              <h3 className="text-xl font-bold text-theme-text mb-2">Ready to Begin Analysis</h3>
              <p className="text-theme-text-secondary max-w-xl mx-auto">
                Start your first analysis session to monitor posture and gait. Your dashboard will populate with insights as you use the system.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-4">
              <Button
                onClick={() => onNavigate?.("posture")}
                className="bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0"
              >
                <Camera className="w-4 h-4 mr-2" />
                Posture Analysis
              </Button>
              <Button
                variant="outline"
                onClick={() => onNavigate?.("gait")}
                className="border-theme-border text-theme-text hover:bg-theme-tertiary transition-colors duration-200"
              >
                <BarChart3 className="w-4 h-4 mr-2" />
                Gait Analysis
              </Button>
            </div>
          </div>
        </motion.div>
      )}

      {/* Recent Sessions */}
      <motion.section variants={itemVariants}>
        <div className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 backdrop-blur-sm transition-colors duration-200">
          <h3 className="text-sm font-semibold text-theme-text mb-4 flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#38bdf8]" />
            Recent Sessions
          </h3>
          {hasNoData ? (
            <div className="text-center py-12">
              <p className="text-theme-text-secondary mb-2">No sessions yet</p>
              <p className="text-sm text-theme-text-muted">Complete posture or gait analysis to see activity here</p>
            </div>
          ) : (
            <div className="space-y-3">
              {postureSessions.slice(0, 3).map((session: any, index: number) => {
                const timeAgo = Math.round((Date.now() - session.timestamp) / (1000 * 60));
                return (
                  <motion.div
                    key={`posture-${session._id}`}
                    className="flex items-center justify-between p-4 rounded-lg border border-theme-border/40 bg-theme-tertiary/50 hover:border-[var(--border-accent)] transition-colors cursor-pointer"
                    whileHover={{ x: 4 }}
                    onClick={() => onNavigate?.("posture")}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      <div>
                        <p className="text-sm font-medium text-theme-text">Posture session</p>
                        <p className="text-xs text-theme-text-secondary">
                          Score: {(session.postureScore || 0).toFixed(1)}/100 • {timeAgo} min ago
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-theme-text-muted" />
                  </motion.div>
                );
              })}
              {gaitSessions.slice(0, 2).map((session: any) => {
                const timeAgo = Math.round((Date.now() - session.timestamp) / (1000 * 60));
                return (
                  <motion.div
                    key={`gait-${session._id}`}
                    className="flex items-center justify-between p-4 rounded-lg border border-theme-border/40 bg-theme-tertiary/50 hover:border-[#2dd4bf]/30 transition-colors cursor-pointer"
                    whileHover={{ x: 4 }}
                    onClick={() => onNavigate?.("gait")}
                  >
                    <div className="flex items-center gap-4">
                      <div className="w-2 h-2 rounded-full bg-[#2dd4bf] animate-pulse" />
                      <div>
                        <p className="text-sm font-medium text-theme-text">Gait analysis</p>
                        <p className="text-xs text-theme-text-secondary">
                          Symmetry: {session.symmetryScore?.toFixed(1) || "—"}% • {timeAgo} min ago
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-theme-text-muted" />
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </motion.section>
    </motion.div>
  );
}
