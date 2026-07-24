import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import { 
  FileText, 
  Download, 
  Eye, 
  TrendingUp, 
  Activity,
  Target,
  Clock,
  BarChart3,
  Users,
  Calendar,
  Sparkles,
  Award,
  Zap,
  Heart,
  Trash2,
  ChevronDown,
  ChevronUp
} from "lucide-react";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";

export default function Reports() {
  const [selectedType, setSelectedType] = useState<'posture' | 'gait' | 'combined'>('combined');
  const [reportTitle, setReportTitle] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);

  const reports = useQuery(api.reports.getUserReports);
  const postureHistory = useQuery(api.posture.getPostureHistory, { limit: 10 });
  const gaitHistory = useQuery(api.gait.getGaitHistory, { limit: 10 });
  const generateReport = useMutation(api.reports.generateReport);
  const deleteReport = useMutation(api.reports.deleteReport);
  const deleteAllPostureSessions = useMutation(api.reports.deleteAllPostureSessions);
  const deleteAllGaitSessions = useMutation(api.reports.deleteAllGaitSessions);

  const handleGenerateReport = async () => {
    if (!reportTitle.trim()) {
      toast.error("Please enter a report title");
      return;
    }

    setIsGenerating(true);
    try {
      const sessionIds: string[] = [];
      
      if (selectedType === 'posture' || selectedType === 'combined') {
        sessionIds.push(...(postureHistory?.slice(0, 5).map(s => String(s._id)) ?? []));
      }
      
      if (selectedType === 'gait' || selectedType === 'combined') {
        sessionIds.push(...(gaitHistory?.slice(0, 5).map(s => String(s._id)) ?? []));
      }

      await generateReport({
        sessionIds,
        type: selectedType,
        title: reportTitle.trim(),
      });

      toast.success("Report generated successfully!");
      setReportTitle('');
    } catch (error) {
      console.error('Error generating report:', error);
      toast.error("Failed to generate report");
    } finally {
      setIsGenerating(false);
    }
  };

  const formatDate = (timestamp: number) => {
    return new Date(timestamp).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  const handleViewReport = (report: any) => {
    try {
      const newWindow = window.open('', '_blank', 'width=1200,height=800,scrollbars=yes,resizable=yes');
      if (!newWindow) {
        toast.error("Popup blocked. Please allow popups for this site to view reports.");
        return;
      }
      const escapedTitle = report.title.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const escapedSummary = (report.summary || "").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      const escapedRecs = (report.recommendations || []).map((r: string) => r.replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;"));
      newWindow.document.write(`
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="UTF-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>${escapedTitle} - BiomechAI Report</title>
          <script src="https://cdn.tailwindcss.com"></script>
          <script src="https://unpkg.com/framer-motion@10.16.4/dist/framer-motion.js"></script>
          <style>
            @import url('https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700&display=swap');
            body { font-family: 'Inter', sans-serif; }
            .gradient-bg { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); }
            .glass { backdrop-filter: blur(10px); background: rgba(255, 255, 255, 0.1); }
            .animate-fade-in { animation: fadeIn 0.6s ease-out; }
            @keyframes fadeIn { from { opacity: 0; transform: translateY(20px); } to { opacity: 1; transform: translateY(0); } }
            .animate-slide-up { animation: slideUp 0.8s ease-out; }
            @keyframes slideUp { from { opacity: 0; transform: translateY(30px); } to { opacity: 1; transform: translateY(0); } }
            .metric-card { background: linear-gradient(145deg, #ffffff 0%, #f8fafc 100%); }
            .risk-high { background: linear-gradient(145deg, #fee2e2 0%, #fecaca 100%); }
            .risk-moderate { background: linear-gradient(145deg, #fef3c7 0%, #fde68a 100%); }
            .risk-low { background: linear-gradient(145deg, #d1fae5 0%, #a7f3d0 100%); }
          </style>
        </head>
        <body class="bg-gray-50 min-h-screen">
          <!-- Header -->
          <div class="gradient-bg text-white py-8 px-6">
            <div class="max-w-6xl mx-auto">
              <div class="flex items-center justify-between">
                <div class="animate-fade-in">
                  <h1 class="text-4xl font-bold mb-2">${escapedTitle}</h1>
                  <div class="flex items-center space-x-4 text-blue-100">
                    <span class="flex items-center space-x-1">
                      <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fill-rule="evenodd" d="M6 2a1 1 0 00-1 1v1H4a2 2 0 00-2 2v10a2 2 0 002 2h12a2 2 0 002-2V6a2 2 0 00-2-2h-1V3a1 1 0 10-2 0v1H7V3a1 1 0 00-1-1zm0 5a1 1 0 000 2h8a1 1 0 100-2H6z" clip-rule="evenodd"></path>
                      </svg>
                      <span>${formatDate(report.createdAt)}</span>
                    </span>
                    <span class="flex items-center space-x-1">
                      <svg class="w-4 h-4" fill="currentColor" viewBox="0 0 20 20">
                        <path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clip-rule="evenodd"></path>
                      </svg>
                      <span>${report.sessionIds.length} sessions</span>
                    </span>
                    <span class="px-3 py-1 bg-white bg-opacity-20 rounded-full text-sm font-medium">
                      ${report.type.toUpperCase()}
                    </span>
                  </div>
                </div>
                <div class="animate-fade-in">
                  <div class="w-16 h-16 bg-white bg-opacity-20 rounded-full flex items-center justify-center">
                    <svg class="w-8 h-8 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                    </svg>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <!-- Report Content -->
          <div class="max-w-6xl mx-auto px-6 py-8">
            <div class="animate-slide-up">
              <!-- Executive Summary -->
              <div class="bg-white rounded-2xl shadow-xl p-8 mb-8 border border-gray-100">
                <div class="flex items-center space-x-3 mb-6">
                  <div class="w-10 h-10 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
                    <svg class="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clip-rule="evenodd"></path>
                    </svg>
                  </div>
                  <h2 class="text-2xl font-bold text-gray-900">Executive Summary</h2>
                </div>
                <div class="prose prose-lg max-w-none">
                  <div class="whitespace-pre-line text-gray-700 leading-relaxed">${escapedSummary}</div>
                </div>
              </div>

              <!-- Key Metrics -->
              <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
                ${generateMetricsCards(report)}
              </div>

              <!-- Recommendations -->
              <div class="bg-white rounded-2xl shadow-xl p-8 mb-8 border border-gray-100">
                <div class="flex items-center space-x-3 mb-6">
                  <div class="w-10 h-10 bg-gradient-to-r from-green-500 to-emerald-600 rounded-lg flex items-center justify-center">
                    <svg class="w-5 h-5 text-white" fill="currentColor" viewBox="0 0 20 20">
                      <path fill-rule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"></path>
                    </svg>
                  </div>
                  <h2 class="text-2xl font-bold text-gray-900">Recommendations</h2>
                </div>
                <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
                  ${escapedRecs.map((rec: string, index: number) => `
                    <div class="metric-card rounded-xl p-6 border border-gray-200 hover:shadow-lg transition-all duration-300">
                      <div class="flex items-start space-x-3">
                        <div class="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg flex items-center justify-center flex-shrink-0">
                          <span class="text-white font-bold text-sm">${index + 1}</span>
                        </div>
                        <p class="text-gray-700 leading-relaxed">${rec}</p>
                      </div>
                    </div>
                  `).join('')}
                </div>
              </div>

              <!-- Footer -->
              <div class="text-center py-8">
                <div class="inline-flex items-center space-x-2 text-gray-500">
                  <svg class="w-5 h-5" fill="currentColor" viewBox="0 0 20 20">
                    <path fill-rule="evenodd" d="M12.316 3.051a1 1 0 01.633 1.265l-4 12a1 1 0 11-1.898-.632l4-12a1 1 0 011.265-.633zM5.707 6.293a1 1 0 010 1.414L3.414 10l2.293 2.293a1 1 0 11-1.414 1.414l-3-3a1 1 0 010-1.414l3-3a1 1 0 011.414 0zm8.586 0a1 1 0 011.414 0l3 3a1 1 0 010 1.414l-3 3a1 1 0 11-1.414-1.414L16.586 10l-2.293-2.293a1 1 0 010-1.414z" clip-rule="evenodd"></path>
                  </svg>
                  <span>Generated by BiomechAI - Advanced Biomechanical Analysis System</span>
                </div>
              </div>
            </div>
          </div>
        </body>
        </html>
      `);
      newWindow.document.close();
    } catch (err) {
      console.error("Error opening report:", err);
      toast.error("Could not open report view");
    }
  };

  const generateMetricsCards = (report: any) => {
    const summary = report.summary;
    
    // Extract key metrics from summary
    const postureScoreMatch = summary.match(/Overall Posture Score: ([\d.]+)\/100/);
    const gaitSymmetryMatch = summary.match(/Overall Symmetry: ([\d.]+)%/);
    const riskLevelMatch = summary.match(/Risk Level: (LOW|MODERATE|HIGH)/);
    const sessionsCount = report.sessionIds.length;
    
    const postureScore = postureScoreMatch ? parseFloat(postureScoreMatch[1]) : null;
    const gaitSymmetry = gaitSymmetryMatch ? parseFloat(gaitSymmetryMatch[1]) : null;
    const riskLevel = riskLevelMatch ? riskLevelMatch[1] : 'UNKNOWN';
    
    const cards = [];
    
    if (postureScore !== null) {
      const scoreColor = postureScore >= 85 ? 'from-green-500 to-emerald-600' : 
                        postureScore >= 70 ? 'from-yellow-500 to-orange-600' : 
                        'from-red-500 to-pink-600';
      cards.push(`
        <div class="metric-card rounded-xl p-6 border border-gray-200 hover:shadow-lg transition-all duration-300">
          <div class="flex items-center justify-between mb-4">
            <div class="w-12 h-12 bg-gradient-to-r ${scoreColor} rounded-lg flex items-center justify-center">
              <svg class="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z"></path>
              </svg>
            </div>
            <span class="text-2xl font-bold text-gray-900">${postureScore.toFixed(1)}</span>
          </div>
          <h3 class="text-lg font-semibold text-gray-900 mb-1">Posture Score</h3>
          <p class="text-sm text-gray-600">Overall posture quality rating</p>
        </div>
      `);
    }
    
    if (gaitSymmetry !== null) {
      const symmetryColor = gaitSymmetry >= 90 ? 'from-green-500 to-emerald-600' : 
                           gaitSymmetry >= 80 ? 'from-yellow-500 to-orange-600' : 
                           'from-red-500 to-pink-600';
      cards.push(`
        <div class="metric-card rounded-xl p-6 border border-gray-200 hover:shadow-lg transition-all duration-300">
          <div class="flex items-center justify-between mb-4">
            <div class="w-12 h-12 bg-gradient-to-r ${symmetryColor} rounded-lg flex items-center justify-center">
              <svg class="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
                <path fill-rule="evenodd" d="M3 3a1 1 0 000 2v8a2 2 0 002 2h2.586l-1.293 1.293a1 1 0 101.414 1.414L10 15.414l2.293 2.293a1 1 0 001.414-1.414L12.414 15H15a2 2 0 002-2V5a1 1 0 100-2H3zm11.707 4.707a1 1 0 00-1.414-1.414L10 9.586 8.707 8.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clip-rule="evenodd"></path>
              </svg>
            </div>
            <span class="text-2xl font-bold text-gray-900">${gaitSymmetry.toFixed(1)}%</span>
          </div>
          <h3 class="text-lg font-semibold text-gray-900 mb-1">Gait Symmetry</h3>
          <p class="text-sm text-gray-600">Walking pattern balance</p>
        </div>
      `);
    }
    
    const riskColor = riskLevel === 'HIGH' ? 'from-red-500 to-pink-600' : 
                     riskLevel === 'MODERATE' ? 'from-yellow-500 to-orange-600' : 
                     'from-green-500 to-emerald-600';
    cards.push(`
      <div class="metric-card rounded-xl p-6 border border-gray-200 hover:shadow-lg transition-all duration-300">
        <div class="flex items-center justify-between mb-4">
          <div class="w-12 h-12 bg-gradient-to-r ${riskColor} rounded-lg flex items-center justify-center">
            <svg class="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7-4a1 1 0 11-2 0 1 1 0 012 0zM9 9a1 1 0 000 2v3a1 1 0 001 1h1a1 1 0 100-2v-3a1 1 0 00-1-1H9z" clip-rule="evenodd"></path>
            </svg>
          </div>
          <span class="text-lg font-bold text-gray-900">${riskLevel}</span>
        </div>
        <h3 class="text-lg font-semibold text-gray-900 mb-1">Risk Level</h3>
        <p class="text-sm text-gray-600">Health risk assessment</p>
      </div>
    `);
    
    cards.push(`
      <div class="metric-card rounded-xl p-6 border border-gray-200 hover:shadow-lg transition-all duration-300">
        <div class="flex items-center justify-between mb-4">
          <div class="w-12 h-12 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
            <svg class="w-6 h-6 text-white" fill="currentColor" viewBox="0 0 20 20">
              <path fill-rule="evenodd" d="M3 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1zm0 4a1 1 0 011-1h12a1 1 0 110 2H4a1 1 0 01-1-1z" clip-rule="evenodd"></path>
            </svg>
          </div>
          <span class="text-2xl font-bold text-gray-900">${sessionsCount}</span>
        </div>
        <h3 class="text-lg font-semibold text-gray-900 mb-1">Sessions Analyzed</h3>
        <p class="text-sm text-gray-600">Total data points</p>
      </div>
    `);
    
    return cards.join('');
  };

  const handleDownloadReport = (report: any) => {
    // Create a downloadable report
    const reportContent = `
BIOMECHAI ANALYSIS REPORT
========================

Title: ${report.title}
Type: ${report.type}
Generated: ${formatDate(report.createdAt)}
Sessions Analyzed: ${report.sessionIds.length}

SUMMARY
-------
${report.summary}

RECOMMENDATIONS
---------------
${report.recommendations.map((rec: string, index: number) => `${index + 1}. ${rec}`).join('\n')}

---
Generated by BiomechAI
For more information, visit the BiomechAI application.
    `.trim();

    // Create and download file
    const blob = new Blob([reportContent], { type: 'text/plain' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${report.title.replace(/[^a-z0-9]/gi, '_').toLowerCase()}_${new Date(report.createdAt).toISOString().split('T')[0]}.txt`;
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
    
    toast.success("Report downloaded successfully!");
  };

  const handleDeleteReport = async (reportId: string) => {
    if (!confirm('Are you sure you want to delete this report? This action cannot be undone.')) {
      return;
    }
    
    try {
      await deleteReport({ reportId: reportId as Id<"reports"> });
      toast.success("Report deleted successfully");
    } catch (error) {
      console.error('Error deleting report:', error);
      toast.error("Failed to delete report");
    }
  };

  const handleCleanupPostureSessions = async () => {
    if (!confirm('Are you sure you want to delete ALL posture sessions? This action cannot be undone.')) {
      return;
    }
    
    try {
      const result = await deleteAllPostureSessions({});
      toast.success(`Deleted ${result.deletedCount} posture sessions`);
    } catch (error) {
      console.error('Error deleting posture sessions:', error);
      toast.error("Failed to delete posture sessions");
    }
  };

  const handleCleanupGaitSessions = async () => {
    if (!confirm('Are you sure you want to delete ALL gait sessions? This action cannot be undone.')) {
      return;
    }
    
    try {
      const result = await deleteAllGaitSessions({});
      toast.success(`Deleted ${result.deletedCount} gait sessions`);
    } catch (error) {
      console.error('Error deleting gait sessions:', error);
      toast.error("Failed to delete gait sessions");
    }
  };

  const getReportTypeIcon = (type: string) => {
    switch (type) {
      case 'posture': return '🧍';
      case 'gait': return '🚶';
      case 'combined': return '📊';
      default: return '📋';
    }
  };

  const [expandedReportId, setExpandedReportId] = useState<string | null>(null);

  const toggleReportExpanded = (reportId: string) => {
    setExpandedReportId((prev) => (prev === reportId ? null : reportId));
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        className="space-y-1"
      >
        <h1 className="text-2xl font-bold text-theme-text flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-theme-tertiary border border-theme-border/60 flex items-center justify-center">
            <FileText className="w-5 h-5 text-[#38bdf8]" />
          </div>
          Assessment Reports
        </h1>
        <p className="text-sm text-theme-text-secondary">
          Medical-style biomechanical analysis reports with trends and AI insights
        </p>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.05 }}
        className="p-4 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200"
      >
        <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
          <Activity className="h-4 w-4 text-[#38bdf8]" />
          Data Overview
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <motion.div
            whileHover={{ borderColor: "var(--border-accent)" }}
            className="p-4 rounded-lg border border-theme-border/60 bg-theme-tertiary/50 flex items-center justify-between"
          >
            <div>
              <h4 className="font-medium text-theme-text">Posture</h4>
              <p className="text-sm text-theme-text-secondary">{postureHistory?.length ?? 0} sessions</p>
            </div>
            <button
              onClick={handleCleanupPostureSessions}
              className="text-xs text-red-400 hover:text-red-300 px-2 py-1 rounded hover:bg-red-500/10"
            >
              <Trash2 className="w-3 h-3 inline mr-1" />Clear
            </button>
          </motion.div>
          <motion.div
            whileHover={{ borderColor: "var(--border-accent)" }}
            className="p-4 rounded-lg border border-theme-border/60 bg-theme-tertiary/50 flex items-center justify-between"
          >
            <div>
              <h4 className="font-medium text-theme-text">Gait</h4>
              <p className="text-sm text-theme-text-secondary">{gaitHistory?.length ?? 0} sessions</p>
            </div>
            <button
              onClick={handleCleanupGaitSessions}
              className="text-xs text-red-400 hover:text-red-300 px-2 py-1 rounded hover:bg-red-500/10"
            >
              <Trash2 className="w-3 h-3 inline mr-1" />Clear
            </button>
          </motion.div>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.1 }}
        className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200"
      >
        <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#38bdf8]" />
          Generate Report
        </h3>
        <div className="space-y-4">
          <input
            type="text"
            value={reportTitle}
            onChange={(e) => setReportTitle(e.target.value)}
            placeholder="Report title..."
            className="w-full px-4 py-3 rounded-lg bg-theme-tertiary border border-theme-border/60 text-theme-text placeholder-theme-text-muted focus:outline-none focus:ring-1 focus:ring-[#38bdf8] focus:border-[#38bdf8] transition-colors duration-200"
          />
          <div className="flex gap-2">
            {(['posture', 'gait', 'combined'] as const).map((t) => (
              <button
                key={t}
                onClick={() => setSelectedType(t)}
                className={cn(
                  "px-4 py-2 rounded-lg text-sm font-medium transition-all",
                  selectedType === t
                    ? "bg-[#38bdf8] text-[#0d1117]"
                    : "bg-theme-tertiary text-theme-text-secondary hover:text-theme-text border border-theme-border/60"
                )}
              >
                {t.charAt(0).toUpperCase() + t.slice(1)}
              </button>
            ))}
          </div>
          <Button
            onClick={handleGenerateReport}
            disabled={isGenerating || !reportTitle.trim()}
            className="w-full bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0 disabled:opacity-50"
          >
            {isGenerating ? (
              <span className="flex items-center justify-center gap-2">
                <span className="animate-spin rounded-full h-4 w-4 border-2 border-[#0d1117] border-t-transparent" />
                Generating...
              </span>
            ) : (
              <span className="flex items-center justify-center gap-2">
                <Sparkles className="w-4 h-4" />
                Generate Report
              </span>
            )}
          </Button>
        </div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.15 }}
        className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200"
      >
        <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
          <FileText className="h-4 w-4 text-[#38bdf8]" />
          Report History
        </h3>
        {!reports ? (
          <div className="flex justify-center py-12">
            <span className="animate-spin rounded-full h-8 w-8 border-2 border-[#38bdf8] border-t-transparent" />
          </div>
        ) : reports.length === 0 ? (
          <div className="text-center py-12">
            <FileText className="w-12 h-12 text-theme-text-muted mx-auto mb-4" />
            <p className="text-theme-text-secondary">No reports yet. Generate your first report above.</p>
          </div>
        ) : (
          <div className="space-y-2">
            {reports.map((report, index) => {
              const reportIdStr = String(report._id);
              const isExpanded = expandedReportId === reportIdStr;
              return (
              <motion.div
                key={report._id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
                className="rounded-xl border border-theme-border/60 bg-theme-tertiary/50 overflow-hidden transition-colors duration-200"
              >
                <button
                  type="button"
                  onClick={() => toggleReportExpanded(reportIdStr)}
                  className="w-full flex items-center justify-between p-4 text-left hover:bg-theme-tertiary transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-theme-secondary border border-theme-border/60 flex items-center justify-center flex-shrink-0">
                      {report.type === 'posture' ? <Users className="w-5 h-5 text-[#38bdf8]" /> :
                       report.type === 'gait' ? <TrendingUp className="w-5 h-5 text-[#2dd4bf]" /> :
                       <BarChart3 className="w-5 h-5 text-[#38bdf8]" />}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-theme-text truncate">{report.title}</h4>
                      <p className="text-xs text-theme-text-secondary">{formatDate(report.createdAt)} · {report.sessionIds.length} sessions</p>
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-medium bg-theme-secondary text-theme-text-secondary">{report.type}</span>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-theme-text-secondary" /> : <ChevronDown className="w-4 h-4 text-theme-text-secondary" />}
                </button>
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.2 }}
                      className="border-t border-theme-border/60 overflow-hidden"
                    >
                      <div className="p-4 space-y-4">
                        <p className="text-sm text-theme-text-secondary whitespace-pre-line line-clamp-6">{report.summary}</p>
                        {report.recommendations.length > 0 && (
                          <div>
                            <p className="text-xs font-medium text-theme-text mb-2 flex items-center gap-1"><Target className="w-3 h-3" /> Insights</p>
                            <ul className="space-y-1 text-sm text-theme-text-secondary">
                              {report.recommendations.slice(0, 4).map((rec, i) => (
                                <li key={i} className="flex gap-2"><span className="text-[#38bdf8]">•</span>{rec}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                        <div className="flex gap-2 pt-2">
                          <Button size="sm" onClick={() => handleViewReport(report)} className="bg-[#38bdf8] hover:bg-[#38bdf8]/90 text-[#0d1117] border-0">
                            <Eye className="w-3 h-3 mr-1" /> View
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => handleDownloadReport(report)} className="border-theme-border text-theme-text hover:bg-theme-tertiary">
                            <Download className="w-3 h-3 mr-1" /> Download
                          </Button>
                          <Button size="sm" variant="ghost" onClick={() => handleDeleteReport(report._id)} className="text-red-400 hover:bg-red-500/10">
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );})}
          </div>
        )}
      </motion.div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.2 }}
        className="p-5 rounded-xl border border-theme-border/60 bg-theme-secondary/40 transition-colors duration-200"
      >
        <h3 className="text-xs font-semibold text-theme-text-secondary uppercase tracking-wider mb-4 flex items-center gap-2">
          <Award className="h-4 w-4 text-[#38bdf8]" />
          Quick templates
        </h3>
        <div className="flex flex-wrap gap-2">
          {[
            { title: "Daily Assessment", type: "combined" as const, icon: Calendar },
            { title: "Weekly Progress", type: "combined" as const, icon: TrendingUp },
            { title: "Posture Focus", type: "posture" as const, icon: Users },
            { title: "Gait Analysis", type: "gait" as const, icon: Activity },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <motion.button
                key={t.title}
                whileHover={{ scale: 1.02 }}
                whileTap={{ scale: 0.98 }}
                onClick={() => { setSelectedType(t.type); setReportTitle(t.title); }}
                className="flex items-center gap-2 px-4 py-2 rounded-lg border border-theme-border/60 bg-theme-tertiary/50 text-sm text-theme-text hover:border-[var(--border-accent)] transition-colors duration-200"
              >
                <Icon className="w-4 h-4 text-theme-text-secondary" />
                {t.title}
              </motion.button>
            );
          })}
        </div>
      </motion.div>
    </div>
  );
}
