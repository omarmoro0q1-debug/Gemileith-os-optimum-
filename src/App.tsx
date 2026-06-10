import React, { useState, useEffect, useCallback } from 'react';
import { predefinedApps } from './data';
import { GemileithIcon } from './components/GemileithIcon';
import { motion, AnimatePresence, useMotionValue, useTransform } from 'motion/react';
import { Layers, Cuboid, Zap, CircleDashed, Mic, Plus, Loader2, Download, ListChecks, Volume2, VolumeX, Moon, Sun, CheckSquare, Square, Search, Cloud, CloudOff } from 'lucide-react';
import { AppProfile, AppCategory } from './types';
import { initAudio, updateAudioForMaterial, muteAudio, triggerHapticInteraction } from './utils/feedback';
import { db } from './firebase';
import { doc, setDoc } from 'firebase/firestore';

const SidebarAppItem = React.memo(({ app, exportMode, exportSelection, handleAppSelect, setContextMenu, themeMode, selectedApp, batteryLow, sidebarPointerX, sidebarPointerY }: any) => {
   const ref = React.useRef<HTMLButtonElement>(null);

   const distance = useTransform([sidebarPointerX, sidebarPointerY], ([px, py]) => {
      if (!ref.current || (px as number) === -1000) return 1000;
      const rect = ref.current.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      return Math.sqrt(((px as number) - cx)**2 + ((py as number) - cy)**2);
   });

   const scale = useTransform(distance, [0, 100], [1.02, 1]);
   const x = useTransform(distance, [0, 100], [8, 0]);
   const bgOpacity = useTransform(distance, [0, 80], [themeMode === 'high-contrast' ? 0.08 : 0.15, 0]);

   return (
      <motion.button
         ref={ref}
         style={{ scale, x }}
         onClick={() => handleAppSelect(app)}
         onContextMenu={(e: any) => {
            if (exportMode) return;
            e.preventDefault();
            setContextMenu({ x: e.clientX, y: e.clientY, app });
         }}
         className={`w-full text-left px-4 py-4 rounded-xl transition-all duration-300 flex items-center justify-between relative ${
           selectedApp.id === app.id && !exportMode
             ? (themeMode === 'high-contrast' ? 'bg-white shadow-[0_0_15px_rgba(0,0,0,0.05)] border border-black/10' : 'bg-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)] border border-white/10')
             : 'border border-transparent'
         }`}
      >
         <motion.div 
            className="absolute inset-0 rounded-xl pointer-events-none"
            style={{ backgroundColor: app.baseColor, opacity: selectedApp.id === app.id ? 0 : bgOpacity }}
         />
         <div className="flex items-center gap-4 relative z-10 w-full">
            {exportMode && (
               <div className="shrink-0 text-gray-400">
                  {exportSelection.has(app.id) ? <CheckSquare size={16} className="text-green-500" /> : <Square size={16} />}
               </div>
            )}
            <div className="relative flex items-center justify-center w-3 h-3 shrink-0">
               <div 
                 className="absolute inset-0 rounded-full z-10" 
                 style={{ backgroundColor: app.baseColor, boxShadow: `0 0 10px ${app.baseColor}` }} 
               />
               {!app.isPaused && app.id === selectedApp.id && !batteryLow && (
                  <motion.div
                    className="absolute inset-0 rounded-full pointer-events-none"
                    style={{ backgroundColor: app.baseColor }}
                    animate={{ 
                      scale: app.tier === 'Essential' ? [1, 3.5, 1] : app.tier === 'Secondary' ? [1, 2.5, 1] : [1, 1.5, 1], 
                      opacity: [0.6, 0, 0.6] 
                    }}
                    transition={{ duration: app.breathingSpeed, repeat: Infinity, ease: 'easeInOut' }}
                  />
               )}
            </div>
            <span className="font-medium truncate">{app.name}</span>
         </div>
      </motion.button>
   );
});

export default function App() {
  const [apps, setApps] = useState<AppProfile[]>(predefinedApps);
  const [selectedApp, setSelectedApp] = useState<AppProfile>(predefinedApps[0]);
  const [analysisMode, setAnalysisMode] = useState(false);
  
  const [categoryFilter, setCategoryFilter] = useState<AppCategory | 'All'>('All');
  
  const [newAppName, setNewAppName] = useState('');
  const [newAppDesc, setNewAppDesc] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [isBatchMode, setIsBatchMode] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number, y: number, app: AppProfile } | null>(null);

  const [audioEnabled, setAudioEnabled] = useState(false);
  const [themeMode, setThemeMode] = useState<'high-contrast' | 'soft-glow'>('soft-glow');

  const [exportMode, setExportMode] = useState(false);
  const [exportSelection, setExportSelection] = useState<Set<string>>(new Set());
  
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const generateInputRef = React.useRef<HTMLInputElement>(null);

  const [syncToCloud, setSyncToCloud] = useState(false);
  const [batteryLow, setBatteryLow] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);
  const [isArchivedExpanded, setIsArchivedExpanded] = useState(false);
  const [fps, setFps] = useState(90);
  const [cpuMock, setCpuMock] = useState<number>(15);
  
  // Track renders via ref to prevent infinite loops from setState inside useEffect
  const renderCountRef = React.useRef(0);
  renderCountRef.current += 1;

  // Targeted cleanup service for global event listeners
  const cleanupService = React.useRef<{ listeners: number }>({ listeners: 0 });

  // FPS Monitor
  useEffect(() => {
     let frameCount = 0;
     let lastTime = performance.now();
     let rAF = 0;
     
     const loop = (now: number) => {
       frameCount++;
       if (now - lastTime >= 1000) {
         setFps(frameCount);
         setCpuMock(parseFloat((Math.random() * 20 + (frameCount < 60 ? 40 : 10)).toFixed(1)));
         frameCount = 0;
         lastTime = now;
       }
       rAF = requestAnimationFrame(loop);
     };
     rAF = requestAnimationFrame(loop);
     cleanupService.current.listeners += 1;
     return () => { cancelAnimationFrame(rAF); cleanupService.current.listeners -= 1; };
  }, []);

  // Cloud Sync Effect
  useEffect(() => {
    if (syncToCloud) {
       const syncData = async () => {
          try {
             await setDoc(doc(db, "app_engine", "profiles_backup"), { apps });
             console.log("Synced to cloud.");
          } catch (e) {
             console.error("Failed to sync to cloud", e);
          }
       };
       // debounce
       const timeout = setTimeout(syncData, 2000);
       return () => clearTimeout(timeout);
    }
  }, [apps, syncToCloud]);

  // Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen(true);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'g') {
        e.preventDefault();
        setIsCommandPaletteOpen(false);
        generateInputRef.current?.focus();
      }
      if (e.key === 'Escape') {
        setIsCommandPaletteOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    cleanupService.current.listeners += 1;
    return () => {
       window.removeEventListener('keydown', handleKeyDown);
       cleanupService.current.listeners -= 1;
    };
  }, []);

  useEffect(() => {
    if (isCommandPaletteOpen) {
      setTimeout(() => {
        searchInputRef.current?.focus();
      }, 50);
    }
  }, [isCommandPaletteOpen]);

  // Service to check time and set initial theme
  useEffect(() => {
    const hour = new Date().getHours();
    if (hour >= 6 && hour < 18) {
      setThemeMode('high-contrast');
    } else {
      setThemeMode('soft-glow');
    }
  }, []);

  // Update audio when app changes or paused state changes
  useEffect(() => {
    if (audioEnabled) {
      if (selectedApp.isPaused) {
        muteAudio();
      } else {
        updateAudioForMaterial(selectedApp.material, selectedApp.breathingSpeed);
      }
    } else {
      muteAudio();
    }
  }, [audioEnabled, selectedApp.id, selectedApp.material, selectedApp.breathingSpeed, selectedApp.isPaused]);

  const toggleAudio = () => {
     if (!audioEnabled) {
        initAudio(); // first initialization on user action
        setAudioEnabled(true);
     } else {
        muteAudio();
        setAudioEnabled(false);
     }
  };

  const categories: (AppCategory | 'All')[] = ['All', 'Social', 'Communication', 'Media', 'System', 'Gaming', 'Productivity', 'Utilities', 'Reading'];
  const baseFilteredApps = apps.filter(app => categoryFilter === 'All' || app.category === categoryFilter);
  const searchFilteredApps = baseFilteredApps.filter(app => app.name.toLowerCase().includes(searchQuery.toLowerCase()));

  const filteredApps = React.useMemo(() => {
    return [...searchFilteredApps].sort((a, b) => {
      const tierOrder = { Essential: 0, Secondary: 1, Utilities: 2, Archived: 3 };
      const tierA = tierOrder[a.tier as keyof typeof tierOrder] ?? 4;
      const tierB = tierOrder[b.tier as keyof typeof tierOrder] ?? 4;
      if (tierA !== tierB) return tierA - tierB;
      return (b.usageFrequency || 0) - (a.usageFrequency || 0);
    });
  }, [searchFilteredApps]);

  const handleAppSelect = useCallback((app: AppProfile) => {
    if (exportMode) {
      toggleExportSelection(app.id);
      return;
    }
    const newFreq = (app.usageFrequency || 0) + 1;
    let newTier: 'Essential' | 'Secondary' | 'Archived' = 'Archived';
    if (newFreq > 20) newTier = 'Essential';
    else if (newFreq > 5) newTier = 'Secondary';
    
    const updatedApp = { ...app, usageFrequency: newFreq, tier: newTier };
    setApps(prev => prev.map(a => a.id === app.id ? updatedApp : a));
    setSelectedApp(updatedApp);
  }, [exportMode]);

  const toggleExportSelection = useCallback((id: string) => {
    setExportSelection(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleExportSelected = () => {
    if (exportSelection.size === 0) return;
    const selectedData = apps.filter(a => exportSelection.has(a.id));
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(selectedData, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", `gemileith_export_${exportSelection.size}_apps.json`);
    document.body.appendChild(downloadAnchorNode); 
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setExportMode(false);
    setExportSelection(new Set());
  };

  // Gemini Generation
  const generateNewApp = async () => {
    if (!newAppName.trim()) return;
    setIsGenerating(true);
    try {
      const appNames = isBatchMode ? newAppName.split(',').map(n => n.trim()).filter(Boolean) : [newAppName.trim()];
      
      for (const name of appNames) {
        const res = await fetch('/api/generate-icon', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ appName: name, appDescription: newAppDesc })
        });
        const generatedProfile: AppProfile = await res.json();
        
        if (generatedProfile && generatedProfile.name) {
          generatedProfile.id = generatedProfile.name.toLowerCase().replace(/\s+/g, '-');
          generatedProfile.versionId = Date.now().toString() + Math.random().toString(36).substr(2, 9);
          
          setApps(prev => {
            const history = prev.filter(a => a.id === generatedProfile.id).slice(0, 2); // keep last 2 versions
            const others = prev.filter(a => a.id !== generatedProfile.id);
            return [generatedProfile, ...history, ...others];
          });
          setSelectedApp(generatedProfile);
        }
      }
      setNewAppName('');
      setNewAppDesc('');
    } catch (e) {
      console.error(e);
      alert("Failed to generate icon profile.");
    } finally {
      setIsGenerating(false);
    }
  };

  // Web Speech API
  const handleVoiceCommand = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert("Speech recognition not supported in this browser.");
      return;
    }
    const recognition = new SpeechRecognition();
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.lang = 'en-US';

    recognition.onstart = () => setIsListening(true);
    recognition.onend = () => setIsListening(false);
    
    recognition.onresult = (event: any) => {
      const transcript = event.results[0][0].transcript.toLowerCase();
      console.log("Voice Command: ", transcript);
      
      if (transcript.includes('analysis mode') || transcript.includes('analyze')) {
        setAnalysisMode(prev => !prev);
      } else if (transcript.includes('select') || transcript.includes('open')) {
        const query = transcript.replace('select', '').replace('open', '').trim();
        const found = apps.find(a => a.name.toLowerCase().includes(query));
        if (found) setSelectedApp(found);
      } else if (transcript.includes('filter')) {
        const query = transcript.replace('filter', '').trim();
        const ctg = categories.find(c => c.toLowerCase() === query);
        if (ctg) setCategoryFilter(ctg);
      }
    };
    recognition.start();
  }, [apps, categories]);

  // Dynamic Background Intensity
  const [interactionSpeed, setInteractionSpeed] = useState(0);
  const [ambientLight, setAmbientLight] = useState(1);

  useEffect(() => {
    let lastTime = Date.now();
    let lastX = 0;
    let lastY = 0;
    let maxSpeed = 0;

    const handleMouseMove = (e: MouseEvent) => {
      const now = Date.now();
      const dt = now - lastTime;
      if (dt === 0) return;

      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      const speed = distance / dt;

      maxSpeed = Math.max(maxSpeed, speed);
      
      lastTime = now;
      lastX = e.clientX;
      lastY = e.clientY;
    };

    const interval = setInterval(() => {
      setInteractionSpeed(prev => {
        const target = Math.min(1, maxSpeed / 2); // 2 is a fast swipe
        // ease towards target
        const newSpeed = prev + (target - prev) * 0.1;
        maxSpeed = 0; // reset for next tick
        
        if (Math.abs(target - prev) < 0.01) return target;
        return newSpeed;
      });
    }, 50);

    const updateAmbientLight = () => {
        const now = new Date();
        const timeDec = now.getHours() + now.getMinutes() / 60;
        // Peak light at noon (12:00), lowest at midnight
        const light = (Math.cos((timeDec - 12) / 24 * Math.PI * 2) + 1) / 2;
        setAmbientLight(light);
        setThemeMode(light > 0.4 ? 'high-contrast' : 'soft-glow');
    };

    updateAmbientLight(); // initial
    const themeInterval = setInterval(updateAmbientLight, 60000);

    // PowerGovernor Service: Battery Listener
    let batteryObj: any = null;
    const handleBatteryChange = () => {
      setBatteryLow(batteryObj ? batteryObj.level <= 0.15 : false);
    };

    if ('getBattery' in navigator) {
      (navigator as any).getBattery().then((battery: any) => {
        batteryObj = battery;
        setBatteryLow(battery.level <= 0.15); // Drop constraint down to 15% charge
        battery.addEventListener('levelchange', handleBatteryChange);
        cleanupService.current.listeners += 1;
      });
    }

    window.addEventListener('mousemove', handleMouseMove);
    cleanupService.current.listeners += 1;

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      cleanupService.current.listeners -= 1;
      clearInterval(interval);
      clearInterval(themeInterval);
      if (batteryObj) {
         batteryObj.removeEventListener('levelchange', handleBatteryChange);
         cleanupService.current.listeners -= 1;
      }
    };
  }, []);

  const sidebarPointerX = useMotionValue(-1000);
  const sidebarPointerY = useMotionValue(-1000);

  // Compute theme variables
  const themeVars = themeMode === 'high-contrast' 
      ? "bg-[#DDE2E7] text-[#1A1A1A] selection:bg-[#000000] selection:text-white" 
      : "bg-[#0A0E12] text-white selection:bg-[#00FFFF] selection:text-black";
      
  const sidebarVars = themeMode === 'high-contrast'
      ? "bg-[#F0F4F8] border-black/10"
      : "bg-[#0F141A] border-white/5";
      
  const canvasGradient = themeMode === 'high-contrast'
      ? "from-[#DDE2E7] to-[#C9D1D9]"
      : "from-[#0A0E12] to-[#040608]";

  return (
    <div 
      className={`min-h-screen font-sans flex transition-colors duration-1000 ${themeVars}`}
      style={{ 
        filter: `contrast(${95 + interactionSpeed * 15 + ambientLight * 10}%) saturate(${90 + interactionSpeed * 40 + ambientLight * 20}%)` 
      }}
    >
      {/* Sidebar: App Library */}
      <div 
        className={`w-80 border-r p-6 flex flex-col h-screen overflow-y-auto transition-colors duration-1000 ${sidebarVars}`}
        onPointerMove={(e) => {
           sidebarPointerX.set(e.clientX);
           sidebarPointerY.set(e.clientY);
        }}
        onPointerLeave={() => {
           sidebarPointerX.set(-1000);
           sidebarPointerY.set(-1000);
        }}
      >
        <div className="mb-8">
          <h1 className="text-2xl font-bold tracking-tight mb-2">Gemileith Engine</h1>
          <p className={`text-sm ${themeMode === 'high-contrast' ? 'text-gray-600' : 'text-gray-400'}`}>Dynamic Icon Rendering System v6.0</p>
        </div>

        {/* Generate Custom App */}
        <div className={`mb-8 p-4 rounded-xl border relative ${themeMode === 'high-contrast' ? 'bg-white/50 border-black/10' : 'bg-white/5 border-white/10'}`}>
           <div className="flex items-center justify-between mb-3">
             <h3 className={`text-sm font-medium ${themeMode === 'high-contrast' ? 'text-gray-800' : 'text-gray-300'}`}>Generate Profile</h3>
             <button title="Toggle Batch Mode" onClick={() => setIsBatchMode(!isBatchMode)} className={`p-1.5 rounded-md ${isBatchMode ? 'bg-[#00FFFF] text-black' : (themeMode === 'high-contrast' ? 'bg-black/5 text-gray-600' : 'bg-white/10 text-gray-400')}`}>
               <ListChecks size={14} />
             </button>
           </div>
           
           <input 
              ref={generateInputRef}
              type="text" 
              placeholder={isBatchMode ? "App Names (comma separated)" : "App Name (e.g. Weather)"} 
              className={`w-full border rounded-lg px-3 py-2 text-sm mb-2 focus:outline-none transition-colors ${themeMode === 'high-contrast' ? 'bg-white border-black/10 focus:border-black/30' : 'bg-black/40 border-white/10 focus:border-white/30'}`}
              value={newAppName}
              onChange={e => setNewAppName(e.target.value)}
           />
           <input 
              type="text" 
              placeholder="Brief mechanics/description" 
              className={`w-full border rounded-lg px-3 py-2 text-sm mb-3 focus:outline-none transition-colors ${themeMode === 'high-contrast' ? 'bg-white border-black/10 focus:border-black/30' : 'bg-black/40 border-white/10 focus:border-white/30'}`}
              value={newAppDesc}
              onChange={e => setNewAppDesc(e.target.value)}
           />
           <button 
              onClick={generateNewApp}
              disabled={isGenerating || !newAppName.trim()}
              className={`w-full font-medium py-2 rounded-lg text-sm flex items-center justify-center gap-2 transition-colors disabled:opacity-50 ${themeMode === 'high-contrast' ? 'bg-black text-white hover:bg-black/80' : 'bg-white text-black hover:bg-gray-200'}`}
           >
              {isGenerating ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
              Generate via Gemini
           </button>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap gap-2 mb-4">
           {categories.map(cat => (
              <button 
                 key={cat} 
                 onClick={() => setCategoryFilter(cat)}
                 className={`px-3 py-1 text-xs rounded-full border transition-all ${
                    categoryFilter === cat 
                      ? (themeMode === 'high-contrast' ? 'bg-black text-white border-black' : 'bg-white/20 border-white/30 text-white')
                      : (themeMode === 'high-contrast' ? 'border-black/10 text-gray-600 hover:text-black' : 'border-white/5 text-gray-500 hover:text-gray-300')
                 }`}
              >
                 {cat}
              </button>
           ))}
        </div>
        
        <div className="flex items-center justify-between mb-4 mt-2">
            <button 
                onClick={() => {
                   if (exportMode) setExportSelection(new Set());
                   setExportMode(!exportMode);
                }}
                className={`text-xs px-3 py-1.5 rounded-lg border transition-all flex items-center gap-2 ${exportMode ? (themeMode === 'high-contrast' ? 'bg-black text-white' : 'bg-white text-black') : (themeMode === 'high-contrast' ? 'border-black/10 text-gray-600' : 'border-white/10 text-gray-400')}`}
            >
                {exportMode ? "Cancel Export" : "Select for Export"}
            </button>
            {exportMode && (
                <button 
                   onClick={handleExportSelected}
                   disabled={exportSelection.size === 0}
                   className={`text-xs px-3 py-1.5 rounded-lg transition-all flex items-center gap-2 ${exportSelection.size > 0 ? 'bg-green-500 text-white' : 'bg-gray-500/50 text-white/50'}`}
                >
                   <Download size={12} /> Export ({exportSelection.size})
                </button>
            )}
        </div>

        <div className="space-y-2 flex-1 overflow-y-auto pr-2">
          {(() => {
             const uniqueFiltered = filteredApps.reduce((acc: AppProfile[], current) => {
               if (!acc.find(a => a.id === current.id)) acc.push(current);
               return acc;
             }, []);
             const unarchived = uniqueFiltered.filter(a => a.tier !== 'Archived');
             const archived = uniqueFiltered.filter(a => a.tier === 'Archived');
             return (
                <>
                   {unarchived.map(app => (
                      <SidebarAppItem
                         key={app.versionId || app.id}
                         app={app}
                         exportMode={exportMode}
                         exportSelection={exportSelection}
                         handleAppSelect={handleAppSelect}
                         setContextMenu={setContextMenu}
                         themeMode={themeMode}
                         selectedApp={selectedApp}
                         batteryLow={batteryLow}
                         sidebarPointerX={sidebarPointerX}
                         sidebarPointerY={sidebarPointerY}
                      />
                   ))}
                   {archived.length > 0 && (
                      <div className="pt-4 mt-2 border-t border-gray-500/20">
                         <button 
                            onClick={() => setIsArchivedExpanded(!isArchivedExpanded)}
                            className={`w-full text-left px-4 py-2 font-medium text-xs uppercase tracking-wider rounded-lg transition-colors ${themeMode === 'high-contrast' ? 'text-gray-500 hover:bg-black/5' : 'text-gray-400 hover:bg-white/5'}`}
                         >
                            Archived ({archived.length})
                         </button>
                         <AnimatePresence>
                            {isArchivedExpanded && (
                               <motion.div
                                  initial={{ height: 0, opacity: 0 }}
                                  animate={{ height: 'auto', opacity: 1 }}
                                  exit={{ height: 0, opacity: 0 }}
                                  className="overflow-hidden mt-2 space-y-2"
                               >
                                  {archived.map(app => (
                                     <SidebarAppItem
                                        key={app.versionId || app.id}
                                        app={app}
                                        exportMode={exportMode}
                                        exportSelection={exportSelection}
                                        handleAppSelect={handleAppSelect}
                                        setContextMenu={setContextMenu}
                                        themeMode={themeMode}
                                        selectedApp={selectedApp}
                                        batteryLow={batteryLow}
                                        sidebarPointerX={sidebarPointerX}
                                        sidebarPointerY={sidebarPointerY}
                                     />
                                  ))}
                               </motion.div>
                            )}
                         </AnimatePresence>
                      </div>
                   )}
                </>
             );
          })()}
        </div>
      </div>

      {/* Main Canvas: Renderer Workspace */}
      <div className={`flex-1 relative flex flex-col items-center justify-center overflow-hidden transition-colors duration-1000 bg-gradient-to-br ${canvasGradient}`}>
        {/* Background Ambience based on selected app */}
        <motion.div 
          className="absolute rounded-full pointer-events-none mix-blend-screen"
          style={{ width: 800, height: 800 }}
          animate={{ 
             backgroundColor: selectedApp.baseColor,
             opacity: 0.1 + (interactionSpeed * 0.4),
             scale: 1 + (interactionSpeed * 0.5),
             filter: `blur(${150 - interactionSpeed * 50}px)`
          }}
          transition={{ duration: 0.2 }}
        />

        {/* Top Controls Toolbar */}
        <div className="absolute top-8 right-8 z-10 flex gap-4">
          <button 
             onClick={() => setShowDiagnostics(prev => !prev)}
             title="OS Diagnostics"
             className={`flex items-center gap-2 px-4 py-3 rounded-full border font-medium transition-all duration-300 ${
                showDiagnostics ? (themeMode === 'high-contrast' ? 'bg-indigo-500/20 border-indigo-500/50 text-indigo-600 shadow-[0_0_15px_rgba(99,102,241,0.3)]' : 'bg-indigo-500/20 border-indigo-500/50 text-indigo-400 shadow-[0_0_15px_rgba(99,102,241,0.3)]') : (themeMode === 'high-contrast' ? 'bg-white border-black/10 hover:bg-gray-100 text-gray-500' : 'bg-white/5 border-white/10 hover:bg-white/10 text-gray-500')
             }`}
          >
             <Zap size={18} />
          </button>

          <button 
             onClick={() => setSyncToCloud(prev => !prev)}
             className={`flex items-center gap-2 px-4 py-3 rounded-full border font-medium transition-all duration-300 ${
                syncToCloud ? (themeMode === 'high-contrast' ? 'bg-blue-500/20 border-blue-500/50 text-blue-600 shadow-[0_0_15px_rgba(59,130,246,0.3)]' : 'bg-blue-500/20 border-blue-500/50 text-blue-400 shadow-[0_0_15px_rgba(59,130,246,0.3)]') : (themeMode === 'high-contrast' ? 'bg-white border-black/10 hover:bg-gray-100 text-gray-500' : 'bg-white/5 border-white/10 hover:bg-white/10 text-gray-500')
             }`}
          >
             {syncToCloud ? <Cloud size={18} /> : <CloudOff size={18} />}
          </button>

          <button 
             onClick={() => setThemeMode(prev => prev === 'high-contrast' ? 'soft-glow' : 'high-contrast')}
             className={`flex items-center gap-2 px-4 py-3 rounded-full border font-medium transition-all duration-300 ${
                themeMode === 'high-contrast' ? 'bg-white border-black/10 hover:bg-gray-100 text-black' : 'bg-white/5 border-white/10 hover:bg-white/10 text-white'
             }`}
          >
             {themeMode === 'high-contrast' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          
          <button 
             onClick={toggleAudio}
             className={`flex items-center gap-2 px-4 py-3 rounded-full border font-medium transition-all duration-300 ${
                audioEnabled ? (themeMode === 'high-contrast' ? 'bg-[#00FFFF]/20 border-[#00FFFF]/50 text-black shadow-[0_0_15px_rgba(0,255,255,0.3)]' : 'bg-[#00FFFF]/20 border-[#00FFFF]/50 text-[#00FFFF] shadow-[0_0_15px_rgba(0,255,255,0.3)]') : (themeMode === 'high-contrast' ? 'bg-white border-black/10 hover:bg-gray-100 text-gray-500' : 'bg-white/5 border-white/10 hover:bg-white/10 text-gray-500')
             }`}
          >
             {audioEnabled ? <Volume2 size={18} className="animate-pulse" /> : <VolumeX size={18} />}
          </button>

          <button 
             onClick={handleVoiceCommand}
             className={`flex items-center gap-2 px-4 py-3 rounded-full border font-medium transition-all duration-300 ${
                isListening ? 'bg-red-500/20 text-red-400 border border-red-500/50 shadow-[0_0_15px_rgba(239,68,68,0.3)]' : (themeMode === 'high-contrast' ? 'bg-white border-black/10 hover:bg-gray-100 text-black' : 'bg-white/5 border-white/10 hover:bg-white/10')
             }`}
          >
             <Mic size={18} className={isListening ? "animate-pulse" : ""} />
          </button>
          <button 
            onClick={() => setAnalysisMode(!analysisMode)}
            className={`flex items-center gap-2 px-6 py-3 rounded-full border font-medium transition-all duration-300 ${
              analysisMode 
                ? (themeMode === 'high-contrast' ? 'bg-black text-white shadow-[0_0_20px_rgba(0,0,0,0.3)] border-transparent' : 'bg-white text-black shadow-[0_0_20px_rgba(255,255,255,0.3)] border-transparent') 
                : (themeMode === 'high-contrast' ? 'bg-white border-black/10 text-black hover:bg-gray-100' : 'bg-white/10 text-white hover:bg-white/20 border-white/10')
            }`}
          >
            <Layers size={18} />
            Analysis Mode (3D Exploded)
          </button>
        </div>

        {/* Dynamic Display Stage */}
        <div className="relative z-10 scale-125">
          <AnimatePresence mode="popLayout">
            <motion.div
              key={selectedApp.id}
              initial={{ scale: 0.8, opacity: 0, filter: 'blur(10px)' }}
              animate={{ scale: 1, opacity: 1, filter: 'blur(0px)' }}
              exit={{ scale: 0.8, opacity: 0 }}
              transition={{ duration: 0.6, type: 'spring' }}
            >
              <GemileithIcon app={selectedApp} exploded={analysisMode} size={160} batteryLow={batteryLow} />
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Inspector Panel Overlay (when analysis is active) */}
        <AnimatePresence>
          {analysisMode && (
            <motion.div 
              className="absolute bottom-12 max-w-2xl text-center z-10"
              initial={{ y: 20, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 20, opacity: 0 }}
              key={selectedApp.id + '-desc'}
            >
              <div className={`backdrop-blur-md border rounded-2xl p-6 shadow-2xl ${themeMode === 'high-contrast' ? 'bg-white/80 border-black/10' : 'bg-black/40 border-white/10'}`}>
                  <div className="flex items-center justify-between mb-4">
                     <h2 className={`text-xl font-medium tracking-wide flex items-center gap-2 ${themeMode === 'high-contrast' ? 'text-black' : 'text-white'}`}>
                       <Cuboid size={20} style={{ color: selectedApp.baseColor }} />
                       {selectedApp.name} Profile
                     </h2>
                     <button
                        onClick={() => {
                          const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(selectedApp, null, 2));
                          const downloadAnchorNode = document.createElement('a');
                          downloadAnchorNode.setAttribute("href", dataStr);
                          downloadAnchorNode.setAttribute("download", `${selectedApp.name.toLowerCase()}_gemileith_profile.json`);
                          document.body.appendChild(downloadAnchorNode); 
                          downloadAnchorNode.click();
                          downloadAnchorNode.remove();
                        }}
                        className={`flex items-center gap-2 text-xs hover:opacity-80 px-3 py-1.5 rounded-lg transition-colors border ${themeMode === 'high-contrast' ? 'bg-black/5 border-black/10 text-black' : 'bg-white/10 border-white/5 text-white'}`}
                     >
                       <Download size={14} /> Export JSON
                     </button>
                  </div>
                  <p className={`text-sm leading-relaxed mb-6 ${themeMode === 'high-contrast' ? 'text-gray-700' : 'text-gray-400'}`}>{selectedApp.description}</p>
                  
                  <div className="grid grid-cols-3 gap-4 text-left">
                     <div className={`border rounded-lg p-3 ${themeMode === 'high-contrast' ? 'bg-black/5 border-black/5' : 'bg-white/5 border-white/5'}`}>
                        <div className="text-xs text-gray-500 uppercase tracking-widest mb-1 flex items-center gap-1"><Zap size={10} /> Core Energy</div>
                        <div className="text-sm font-mono" style={{ color: selectedApp.baseColor }}>{selectedApp.baseColor}</div>
                     </div>
                     <div className={`border rounded-lg p-3 ${themeMode === 'high-contrast' ? 'bg-black/5 border-black/5' : 'bg-white/5 border-white/5'}`}>
                        <div className="text-xs text-gray-500 uppercase tracking-widest mb-1 flex items-center gap-1"><CircleDashed size={10} /> Breathing</div>
                        <div className={`text-sm font-mono ${themeMode === 'high-contrast' ? 'text-black' : 'text-white'}`}>{selectedApp.breathingSpeed}s cycle</div>
                     </div>
                     <div className={`border rounded-lg p-3 ${themeMode === 'high-contrast' ? 'bg-black/5 border-black/5' : 'bg-white/5 border-white/5'}`}>
                        <div className="text-xs text-gray-500 uppercase tracking-widest mb-1 flex items-center gap-1"><Layers size={10} /> Material</div>
                        <div className={`text-sm font-mono capitalize ${themeMode === 'high-contrast' ? 'text-black' : 'text-white'}`}>{selectedApp.material}</div>
                     </div>
                  </div>
                  
                  {/* Versions / Iteration History */}
                  {(() => {
                     const iterations = apps.filter(a => a.id === selectedApp.id);
                     if (iterations.length > 1) {
                        return (
                           <div className={`mt-6 pt-4 border-t flex items-center justify-center gap-3 ${themeMode === 'high-contrast' ? 'border-black/10' : 'border-white/10'}`}>
                              <span className="text-xs text-gray-500 uppercase tracking-widest">Iterations</span>
                              <div className="flex gap-2">
                                 {iterations.map((iteration, i) => (
                                    <button 
                                      key={iteration.versionId || iteration.id + i}
                                      onClick={() => setSelectedApp(iteration)}
                                      title={iteration.material}
                                      className={`w-4 h-4 rounded-full border transition-all ${selectedApp.versionId === iteration.versionId ? (themeMode==='high-contrast' ? 'scale-125 ring-2 ring-black/50 border-white' : 'scale-125 ring-2 ring-white/50 border-black') : 'opacity-40 hover:opacity-100'} ${themeMode === 'high-contrast' ? 'border-black/20' : 'border-white/20'}`}
                                      style={{ backgroundColor: iteration.baseColor }}
                                    />
                                 ))}
                              </div>
                           </div>
                        );
                     }
                  })()}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* OS Diagnostics Tool */}
        <AnimatePresence>
           {showDiagnostics && (
              <motion.div 
                initial={{ opacity: 0, x: 20 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 20 }}
                className={`absolute right-12 top-1/2 -translate-y-1/2 p-5 rounded-xl border backdrop-blur-md z-30 font-mono text-xs w-72 shadow-[0_20px_50px_rgba(0,0,0,0.5)] ${
                  themeMode === 'high-contrast' ? 'bg-white/90 border-black/10 text-black' : 'bg-[#0A0E12] border-white/10 text-white'
                }`}
              >
                 <div className="mb-4 uppercase tracking-widest text-indigo-400 font-bold flex gap-2 items-center"><Zap size={14}/> OS Diagnostics</div>
                 <div className="flex justify-between py-1 border-b border-white/5 text-[11px] mb-1"><span className="opacity-60">Main App Renders</span> <span className="font-bold">{renderCountRef.current}</span></div>
                 <div className="flex justify-between py-1 border-b border-white/5 text-[11px] mb-1"><span className="opacity-60">Mounted Hooks</span> <span className="font-bold">{cleanupService.current.listeners}</span></div>
                 <div className="flex justify-between py-1 border-b border-white/5 text-[11px] mb-1"><span className="opacity-60">Platform Battery</span> <span className={batteryLow ? 'text-red-400 font-bold' : 'text-green-400 font-bold'}>{batteryLow ? 'LOW (Optimized)' : 'NORMAL'}</span></div>
                 <div className="flex justify-between py-1 border-b border-white/5 text-[11px] mb-1"><span className="opacity-60">Pointer Velocity</span> <span className="font-bold">{(interactionSpeed * 100).toFixed(1)} unit/s</span></div>
                 <div className="mt-4 pt-3 flex items-start gap-2 text-[10px] opacity-50 border-t border-white/10 leading-relaxed">
                    Memoization layer is active. GemileithIcon isolated from structural UI render cycles to maintain &gt;60fps.
                 </div>
              </motion.div>
           )}
        </AnimatePresence>

        {/* Legend for Analysis Mode */}
        <AnimatePresence>
          {analysisMode && (
            <motion.div 
              initial={{ opacity: 0, x: -20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              className={`absolute left-12 top-1/2 -translate-y-1/2 space-y-12 text-xs font-mono tracking-widest uppercase z-10 pointer-events-none ${themeMode === 'high-contrast' ? 'text-gray-600' : 'text-gray-400'}`}
            >
               <div className="flex items-center gap-4">
                  <span className={`w-12 h-px ${themeMode === 'high-contrast' ? 'bg-black/20' : 'bg-white/20'}`}></span>
                  <span>4. Core Pulse</span>
               </div>
               <div className="flex items-center gap-4">
                  <span className={`w-12 h-px ${themeMode === 'high-contrast' ? 'bg-black/20' : 'bg-white/20'}`}></span>
                  <span>3. Wear & Effects</span>
               </div>
               <div className="flex items-center gap-4">
                  <span className={`w-12 h-px ${themeMode === 'high-contrast' ? 'bg-black/20' : 'bg-white/20'}`}></span>
                  <span>2. Structural Material</span>
               </div>
               <div className="flex items-center gap-4">
                  <span className={`w-12 h-px ${themeMode === 'high-contrast' ? 'bg-black/20' : 'bg-white/20'}`}></span>
                  <span>1. Abyss Shadow</span>
               </div>
            </motion.div>
          )}
        </AnimatePresence>
        
        {/* Context Menu Tooltip */}
        <AnimatePresence>
          {contextMenu && (
             <motion.div 
               initial={{ opacity: 0, scale: 0.95 }}
               animate={{ opacity: 1, scale: 1 }}
               exit={{ opacity: 0, scale: 0.95 }}
               className={`fixed z-50 border rounded-xl shadow-2xl p-2 min-w-[200px] ${themeMode === 'high-contrast' ? 'bg-white border-black/10' : 'bg-[#1A1F26] border-white/10'}`}
               style={{ top: contextMenu.y, left: contextMenu.x }}
               onMouseLeave={() => setContextMenu(null)}
             >
                <div className={`text-xs uppercase mb-2 px-3 pt-1 border-b pb-2 ${themeMode === 'high-contrast' ? 'text-gray-500 border-black/5' : 'text-gray-500 border-white/5'}`}>Quick Actions</div>
                <button 
                    className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-colors ${themeMode === 'high-contrast' ? 'hover:bg-black/5 text-black' : 'hover:bg-white/10 text-white'}`}
                    onClick={() => {
                        setApps(prev => prev.map(a => a.versionId === contextMenu.app.versionId && a.id === contextMenu.app.id ? { ...a, isPaused: !a.isPaused } : a));
                        if (selectedApp.id === contextMenu.app.id) {
                            setSelectedApp(prev => ({ ...prev, isPaused: !prev.isPaused }));
                        }
                        setContextMenu(null);
                    }}
                >
                    {contextMenu.app.isPaused ? "▶️ Resume Breathing" : "⏸ Pause Breathing"}
                </button>
                <button 
                    className={`w-full text-left px-3 py-2 text-sm rounded-lg transition-colors mt-1 ${themeMode === 'high-contrast' ? 'hover:bg-red-500/10 text-red-600' : 'hover:bg-red-500/10 text-red-400'}`}
                    onClick={() => {
                        const def = predefinedApps.find(pa => pa.id === contextMenu.app.id);
                        if (def) {
                            setApps(prev => prev.map(a => a.id === contextMenu.app.id ? def : a));
                            if (selectedApp.id === contextMenu.app.id) setSelectedApp(def);
                        } else {
                            const remaining = apps.filter(a => a.id !== contextMenu.app.id);
                            setApps(remaining);
                            if (selectedApp.id === contextMenu.app.id && remaining.length > 0) setSelectedApp(remaining[0]);
                        }
                        setContextMenu(null);
                    }}
                >
                    ↺ Reset to Default / Delete
                </button>
             </motion.div>
          )}
        </AnimatePresence>

        {/* Command Palette Overlay */}
        <AnimatePresence>
           {isCommandPaletteOpen && (
              <motion.div 
                 initial={{ opacity: 0 }}
                 animate={{ opacity: 1 }}
                 exit={{ opacity: 0 }}
                 className="fixed inset-0 z-[100] flex items-start justify-center pt-[15vh] bg-black/60 backdrop-blur-sm"
                 onClick={() => setIsCommandPaletteOpen(false)}
              >
                 <motion.div
                    initial={{ scale: 0.95, opacity: 0, y: -20 }}
                    animate={{ scale: 1, opacity: 1, y: 0 }}
                    exit={{ scale: 0.95, opacity: 0, y: -20 }}
                    onClick={e => e.stopPropagation()}
                    className={`w-full max-w-lg rounded-2xl shadow-2xl overflow-hidden border ${themeMode === 'high-contrast' ? 'bg-white border-black/10' : 'bg-[#1A1F26] border-white/10'}`}
                 >
                    <div className={`p-4 border-b flex items-center gap-3 ${themeMode === 'high-contrast' ? 'border-black/5' : 'border-white/5'}`}>
                       <Search size={20} className={themeMode === 'high-contrast' ? 'text-gray-400' : 'text-gray-500'} />
                       <input 
                          ref={searchInputRef}
                          autoFocus
                          type="text" 
                          placeholder="Search apps..." 
                          className={`w-full bg-transparent border-none focus:outline-none text-lg ${themeMode === 'high-contrast' ? 'text-black placeholder:text-gray-400' : 'text-white placeholder:text-gray-500'}`}
                          value={searchQuery}
                          onChange={e => setSearchQuery(e.target.value)}
                       />
                       <div className="text-xs text-gray-500 border border-gray-500/30 rounded px-2 py-0.5">ESC</div>
                    </div>
                    <div className="max-h-[60vh] overflow-y-auto p-2">
                       {filteredApps.length === 0 ? (
                          <div className={`p-8 text-center text-sm ${themeMode === 'high-contrast' ? 'text-gray-500' : 'text-gray-400'}`}>
                             No results found for "{searchQuery}"
                          </div>
                       ) : (
                          filteredApps.reduce((acc: AppProfile[], current) => {
                             if (!acc.find(a => a.id === current.id)) acc.push(current);
                             return acc;
                          }, []).map(app => (
                             <button
                                key={app.id}
                                onClick={() => {
                                   setSelectedApp(app);
                                   setIsCommandPaletteOpen(false);
                                   setSearchQuery('');
                                }}
                                className={`w-full text-left p-3 rounded-xl flex items-center gap-3 transition-colors ${themeMode === 'high-contrast' ? 'hover:bg-black/5' : 'hover:bg-white/5'}`}
                             >
                                <div className="w-8 h-8 rounded-full flex items-center justify-center border border-white/10" style={{ backgroundColor: app.baseColor }}>
                                   <Layers size={14} className="text-white" />
                                </div>
                                <div>
                                   <div className={`font-medium ${themeMode === 'high-contrast' ? 'text-black' : 'text-white'}`}>{app.name}</div>
                                   <div className={`text-xs ${themeMode === 'high-contrast' ? 'text-gray-500' : 'text-gray-400'}`}>{app.category}</div>
                                </div>
                             </button>
                          ))
                       )}
                    </div>
                 </motion.div>
              </motion.div>
           )}
        </AnimatePresence>
      </div>
    </div>
  );
}
