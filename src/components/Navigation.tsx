import React from 'react'
import { motion } from 'framer-motion'
import { Activity, Camera, BarChart3, MessageCircle, FileText } from 'lucide-react'
import { ThemeToggle } from './ui/theme-toggle'
import { Button } from './ui/button'
import { cn } from '../lib/utils'

interface NavigationProps {
  activeTab: string
  onTabChange: (tab: string) => void
}

const tabs = [
  { id: 'dashboard', label: 'Dashboard', icon: Activity },
  { id: 'posture', label: 'Posture', icon: Camera },
  { id: 'gait', label: 'Gait', icon: BarChart3 },
  { id: 'chat', label: 'AI Assistant', icon: MessageCircle },
  { id: 'reports', label: 'Reports', icon: FileText },
]

export default function Navigation({ activeTab, onTabChange }: NavigationProps) {
  return (
    <motion.nav
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.3, ease: "easeOut" }}
      className="sticky top-0 z-50 bg-theme-primary/95 backdrop-blur-xl border-b border-theme-border/60 transition-colors duration-200"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14">
          <motion.div
            initial={{ scale: 0.95 }}
            animate={{ scale: 1 }}
            className="flex items-center gap-3"
          >
            <div className="w-9 h-9 rounded-lg overflow-hidden border border-theme-border/60">
              <img src="/logo.png" alt="BiomechAI" className="w-full h-full object-cover" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-theme-text">BiomechAI</h1>
              <p className="text-[10px] text-theme-text-muted">Biomechanical Analysis</p>
            </div>
          </motion.div>

          <div className="hidden md:flex items-center gap-1">
            {tabs.map((tab, index) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <motion.div
                  key={tab.id}
                  initial={{ opacity: 0, y: -4 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.05 * index }}
                >
                  <Button
                    variant="ghost"
                    onClick={() => onTabChange(tab.id)}
                    className={cn(
                      "flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all duration-200",
                      isActive
                        ? "bg-theme-tertiary text-theme-text border border-theme-border shadow-sm"
                        : "text-theme-text-secondary hover:text-theme-text hover:bg-theme-tertiary/50"
                    )}
                  >
                    <Icon className="w-4 h-4" />
                    <span>{tab.label}</span>
                  </Button>
                </motion.div>
              )
            })}
          </div>

          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }}>
            <ThemeToggle />
          </motion.div>
        </div>

        <div className="md:hidden pb-3">
          <div className="grid grid-cols-5 gap-1">
            {tabs.map((tab) => {
              const Icon = tab.icon
              const isActive = activeTab === tab.id
              return (
                <Button
                  key={tab.id}
                  variant="ghost"
                  onClick={() => onTabChange(tab.id)}
                  className={cn(
                    "flex flex-col items-center gap-1 p-2 rounded-lg text-xs transition-colors duration-200",
                    isActive ? "bg-theme-tertiary text-theme-text shadow-sm" : "text-theme-text-secondary"
                  )}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </Button>
              )
            })}
          </div>
        </div>
      </div>
    </motion.nav>
  )
}
