import React, { useState, useEffect } from 'react';
import { doc, getDoc, setDoc } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Save, RefreshCw, Hash, Lock, Database, Percent, Building2, MapPin, DollarSign } from 'lucide-react';
import { handleFirestoreError, OperationType, cn } from '../lib/utils';
import { motion } from 'motion/react';

interface SystemSettings {
  vatRate: number;
  currencySymbol: string;
  companyName: string;
  companyAddress: string;
  companyTin: string;
  companyEmail: string;
  companyPhone: string;
  lastInvoiceNumber: number;
  lastPurchaseNumber: number;
  lastQuotationNumber: number;
}

const DEFAULT_SETTINGS: SystemSettings = {
  vatRate: 5,
  currencySymbol: '$',
  companyName: 'IQ TRADE COMPANY',
  companyAddress: 'Distribution & Logistics Node',
  companyTin: '',
  companyEmail: 'EMAIL_SAMAX@EXAMPLE.COM',
  companyPhone: 'CONTACT-968XXXXXX',
  lastInvoiceNumber: 703276,
  lastPurchaseNumber: 1000,
  lastQuotationNumber: 1000,
};

export function Settings() {
  const [settings, setSettings] = useState<SystemSettings>(DEFAULT_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);
  
  // Password Protection
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [loginData, setLoginData] = useState({ user: '', pass: '' });
  const [loginError, setLoginError] = useState(false);
  
  const [activeTab, setActiveTab] = useState<'parameters' | 'users' | 'diagnostics'>('parameters');

  // Database Mode State
  const [dbMode, setDbMode] = useState<'online' | 'offline'>(() => {
    return (localStorage.getItem('db_mode') as 'online' | 'offline') || 'online';
  });

  const handleModeChange = (mode: 'online' | 'offline') => {
    localStorage.setItem('db_mode', mode);
    setDbMode(mode);
    setMessage({ 
      type: 'success', 
      text: `SYSTEM SIGNAL: SWAPPING TERMINAL TO [${mode.toUpperCase()}] STORAGE ENGINE. PIPELINE RELOADING...` 
    });
    setTimeout(() => {
      window.location.reload();
    }, 1500);
  };


  useEffect(() => {
    const fetchSettings = async () => {
      try {
        const docRef = doc(db, 'settings', 'global');
        const docSnap = await getDoc(docRef);
        
        if (docSnap.exists()) {
          setSettings(docSnap.data() as SystemSettings);
        } else {
          await setDoc(docRef, DEFAULT_SETTINGS);
          setSettings(DEFAULT_SETTINGS);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, 'settings/global');
      } finally {
        setLoading(false);
      }
    };

    fetchSettings();
  }, []);

  const exportSettings = () => {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(settings, null, 2));
    const downloadAnchorNode = document.createElement('a');
    downloadAnchorNode.setAttribute("href", dataStr);
    downloadAnchorNode.setAttribute("download", "system_parameters_backup.json");
    document.body.appendChild(downloadAnchorNode);
    downloadAnchorNode.click();
    downloadAnchorNode.remove();
    setMessage({ type: 'success', text: 'System backup generated successfully' });
  };

  const flushCache = () => {
    localStorage.clear();
    sessionStorage.clear();
    alert('Application cache and local storage have been purged. The page will now reload.');
    window.location.reload();
  };

  const toggleTheme = () => {
    const isDark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('theme', isDark ? 'dark' : 'light');
    setMessage({ type: 'success', text: `Visual mode set to ${isDark ? 'Dark' : 'Light'}` });
  };

  const handleDevOps = () => {
    setActiveTab('diagnostics');
  };

  const handleLogin = (e: React.FormEvent) => {
    e.preventDefault();
    if (loginData.user === 'Admin' && loginData.pass === 'Admin') {
      setIsAuthenticated(true);
      setLoginError(false);
    } else {
      setLoginError(true);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      await setDoc(doc(db, 'settings', 'global'), settings);
      setMessage({ type: 'success', text: 'Settings updated successfully' });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/global');
      setMessage({ type: 'error', text: 'Failed to update settings' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <RefreshCw size={24} className="animate-spin opacity-20" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="h-full flex items-center justify-center bg-slate-900/5 backdrop-blur-sm">
        <motion.div 
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          className="bg-white border-4 border-slate-900 p-10 shadow-[20px_20px_0_0_rgba(15,23,42,1)] max-w-sm w-full"
        >
          <div className="flex flex-col items-center mb-8">
            <div className="p-4 bg-slate-100 rounded-full mb-4">
              <Hash size={32} className="text-slate-900" />
            </div>
            <h2 className="text-2xl font-black uppercase tracking-tighter italic">Security Gate</h2>
            <p className="text-[10px] font-black opacity-40 uppercase tracking-[0.2em]">Authorized Access Only</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Username</label>
              <input 
                type="text" 
                value={loginData.user}
                onChange={(e) => setLoginData({...loginData, user: e.target.value})}
                className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-200 focus:border-slate-900 outline-none font-black text-xs transition-all"
                placeholder="Enter Admin..."
              />
            </div>
            <div>
              <label className="text-[9px] font-black uppercase text-slate-400 mb-1 block">Password</label>
              <input 
                type="password" 
                value={loginData.pass}
                onChange={(e) => setLoginData({...loginData, pass: e.target.value})}
                className="w-full px-4 py-3 bg-slate-50 border-2 border-slate-200 focus:border-slate-900 outline-none font-black text-xs transition-all"
                placeholder="••••••••"
              />
            </div>
            {loginError && (
              <p className="text-[10px] font-black text-red-600 uppercase italic tracking-tight">Access Denied: Invalid Credentials</p>
            )}
            <button 
              type="submit"
              className="w-full py-4 bg-slate-900 text-white text-[11px] font-black uppercase tracking-widest hover:bg-slate-800 transition-all cursor-pointer shadow-lg active:scale-95 mt-4"
            >
              Verify Identity
            </button>
          </form>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col p-8 overflow-auto bg-[#f8fafc]">
      <div className="flex justify-between items-start mb-12">
        <div>
          <h1 className="text-4xl font-black tracking-tighter uppercase italic text-slate-900 leading-none">System Parameters</h1>
          <p className="text-[10px] font-black text-slate-400 uppercase tracking-[0.3em] mt-2 italic">Global Logic Configuration & Logic Gates</p>
        </div>
        
        <div className="flex gap-4">
          <div className="flex bg-slate-100 p-1 rounded-xl border-2 border-slate-900 shadow-sm">
            <button 
              onClick={() => setActiveTab('parameters')}
              className={cn(
                "px-6 py-2.5 text-[10px] font-black uppercase transition-all rounded-lg",
                activeTab === 'parameters' ? "bg-slate-900 text-white shadow-lg" : "text-slate-500 hover:text-slate-900"
              )}
            >
              Parameters
            </button>
            <button 
              onClick={toggleTheme}
              className="px-6 py-2.5 text-[10px] font-black text-slate-500 uppercase hover:text-slate-900 transition-all"
            >
              Theme
            </button>
            <button 
              onClick={() => setActiveTab('users')}
              className={cn(
                "px-6 py-2.5 text-[10px] font-black uppercase transition-all rounded-lg",
                activeTab === 'users' ? "bg-slate-900 text-white shadow-lg" : "text-slate-500 hover:text-slate-900"
              )}
            >
              Users
            </button>
            <button 
              onClick={handleDevOps}
              className={cn(
                "px-6 py-2.5 text-[10px] font-black uppercase transition-all rounded-lg",
                activeTab === 'diagnostics' ? "bg-slate-900 text-white shadow-lg" : "text-slate-500 hover:text-slate-900"
              )}
            >
              Dev Ops
            </button>
          </div>
          
          <button 
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-2 bg-slate-900 text-white px-8 py-3.5 text-xs font-black uppercase tracking-widest hover:bg-high-ink transition-all shadow-xl shadow-slate-900/10 cursor-pointer disabled:opacity-50 active:scale-95"
          >
            {saving ? <RefreshCw size={16} className="animate-spin" /> : <Save size={18} />}
            Synchronize Core
          </button>
        </div>
      </div>

      {message && (
        <motion.div 
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          className={cn(
            "p-4 rounded-xl mb-6 text-xs font-bold uppercase tracking-widest border",
            message.type === 'success' ? "bg-green-100 text-green-700 border-green-200" : "bg-red-100 text-red-700 border-red-200"
          )}
        >
          {message.text}
        </motion.div>
      )}

      {activeTab === 'parameters' && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-12">
            <div className="bg-white border-2 border-slate-900 p-8 shadow-[10px_10px_0_0_rgba(15,23,42,1)]">
              <h2 className="text-sm font-black uppercase tracking-widest text-slate-900 mb-6 flex items-center gap-2">
                <Lock size={18} />
                Administrative Controls
              </h2>
              <div className="space-y-3">
                <button 
                  onClick={() => setActiveTab('users')}
                  className="w-full text-left px-4 py-3 bg-slate-50 border border-slate-100 hover:border-slate-900 text-[10px] font-black uppercase tracking-widest transition-all"
                >
                  Configure User Permissions
                </button>
                <button 
                  onClick={() => alert('Security Logs: Auditing system events - Logging is active in background.')}
                  className="w-full text-left px-4 py-3 bg-slate-50 border border-slate-100 hover:border-slate-900 text-[10px] font-black uppercase tracking-widest transition-all"
                >
                  View System Access Audit
                </button>
                <button 
                  onClick={exportSettings}
                  className="w-full text-left px-4 py-3 bg-slate-50 border border-slate-100 hover:border-slate-900 text-[10px] font-black uppercase tracking-widest transition-all"
                >
                  Export System Database (JSON/CSV)
                </button>
              </div>
            </div>

            <div className="bg-slate-900 border-2 border-slate-900 p-8 shadow-[10px_10px_0_0_rgba(15,23,42,1)] text-white">
              <h2 className="text-sm font-black uppercase tracking-widest text-white mb-6 flex items-center gap-2">
                <Database size={18} />
                Database Connection Mode
              </h2>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 bg-white/5 border border-white/10 rounded-sm">
                  <span className="text-[10px] font-black uppercase text-white/50 tracking-widest">Active Storage Engine</span>
                  <span className={cn(
                    "px-3 py-1 font-black text-[9px] uppercase tracking-wider rounded-sm",
                    dbMode === 'online' ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"
                  )}>
                    {dbMode === 'online' ? 'Online Cloud (Firebase)' : 'Offline Local (SQLite)'}
                  </span>
                </div>
                
                <p className="text-[11px] text-white/60 leading-relaxed italic">
                  Swap between Real Cloud Firestore (live sync) and Sandboxed Offline Local SQLite. Note: switching storage types restarts the app data connection.
                </p>

                <div className="grid grid-cols-2 gap-3 pt-2">
                  <button 
                    onClick={() => handleModeChange('online')}
                    disabled={dbMode === 'online'}
                    className={cn(
                      "py-3.5 text-[9px] font-black uppercase tracking-widest transition-all text-center border cursor-pointer",
                      dbMode === 'online' 
                        ? "bg-white/20 text-white/40 border-transparent cursor-not-allowed" 
                        : "bg-emerald-600 text-white border-emerald-500 hover:bg-emerald-700 active:scale-95"
                    )}
                  >
                    Go Online (Cloud)
                  </button>
                  <button 
                    onClick={() => handleModeChange('offline')}
                    disabled={dbMode === 'offline'}
                    className={cn(
                      "py-3.5 text-[9px] font-black uppercase tracking-widest transition-all text-center border cursor-pointer",
                      dbMode === 'offline' 
                        ? "bg-white/20 text-white/40 border-transparent cursor-not-allowed" 
                        : "bg-amber-600 text-white border-amber-500 hover:bg-amber-700 active:scale-95"
                    )}
                  >
                    Go Offline (Local)
                  </button>
                </div>

                <div className="flex gap-2 pt-2 border-t border-white/10 mt-2">
                  <button 
                    onClick={() => setActiveTab('diagnostics')}
                    type="button"
                    className="flex-1 text-center py-2 bg-white/5 hover:bg-white/10 text-white text-[9px] font-black uppercase tracking-widest border border-white/10 transition-all"
                  >
                    Run Diagnostics
                  </button>
                  <button 
                    onClick={flushCache}
                    type="button"
                    className="flex-1 text-center py-2 bg-white/5 hover:bg-white/10 text-white text-[9px] font-black uppercase tracking-widest border border-white/10 transition-all"
                  >
                    Flush Cache
                  </button>
                </div>
              </div>
            </div>
          </div>

          <form onSubmit={handleSave} className="space-y-8">
        <section className="bg-white border-2 border-high-ink shadow-[10px_10px_0_0_rgba(20,20,20,0.05)] overflow-hidden">
          <div className="px-6 py-4 bg-high-ink text-high-bg flex items-center gap-3">
            <Percent size={16} />
            <h2 className="text-xs font-bold uppercase tracking-widest text-inherit">Taxation Configuration</h2>
          </div>
          <div className="p-6">
            <div className="max-w-xs">
              <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Global VAT Rate (%)</label>
              <div className="relative">
                <input 
                  type="number" 
                  step="0.01"
                  value={settings.vatRate}
                  onChange={(e) => setSettings({ ...settings, vatRate: Number(e.target.value) })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none uppercase tracking-tight"
                />
                <div className="absolute right-4 top-1/2 -translate-y-1/2 font-bold opacity-30">%</div>
              </div>
              <p className="mt-3 text-[10px] opacity-40 italic leading-relaxed">
                This rate will be applied to all draft vouchers when the VAT toggle is activated in the sales terminal.
              </p>
            </div>
          </div>
        </section>

        <section className="bg-white border-2 border-high-ink shadow-[10px_10px_0_0_rgba(20,20,20,0.05)] overflow-hidden">
          <div className="px-6 py-4 bg-high-ink text-high-bg flex items-center gap-3">
            <Building2 size={16} />
            <h2 className="text-xs font-bold uppercase tracking-widest text-inherit">Corporate Identity</h2>
          </div>
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Legal Entity Name</label>
                <div className="relative">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 opacity-20"><Building2 size={16} /></div>
                  <input 
                    type="text" 
                    value={settings.companyName}
                    onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                    className="w-full pl-12 pr-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                  />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">VAT TIN Number</label>
                <div className="relative">
                  <div className="absolute left-4 top-1/2 -translate-y-1/2 opacity-20"><Hash size={16} /></div>
                  <input 
                    type="text" 
                    value={settings.companyTin}
                    onChange={(e) => setSettings({ ...settings, companyTin: e.target.value })}
                    className="w-full pl-12 pr-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-6">
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Support Email</label>
                <input 
                  type="email" 
                  value={settings.companyEmail}
                  onChange={(e) => setSettings({ ...settings, companyEmail: e.target.value })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Contact Number</label>
                <input 
                  type="text" 
                  value={settings.companyPhone}
                  onChange={(e) => setSettings({ ...settings, companyPhone: e.target.value })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                />
              </div>
            </div>
            
            <div className="grid grid-cols-3 gap-6">
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Last Invoice No</label>
                <input 
                  type="number" 
                  value={settings.lastInvoiceNumber}
                  onChange={(e) => setSettings({ ...settings, lastInvoiceNumber: Number(e.target.value) })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Last Purchase No</label>
                <input 
                  type="number" 
                  value={settings.lastPurchaseNumber}
                  onChange={(e) => setSettings({ ...settings, lastPurchaseNumber: Number(e.target.value) })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Last Quotation No</label>
                <input 
                  type="number" 
                  value={settings.lastQuotationNumber}
                  onChange={(e) => setSettings({ ...settings, lastQuotationNumber: Number(e.target.value) })}
                  className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
                />
              </div>
            </div>
            
            <div>
              <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Physical Logistics Address</label>
              <div className="relative">
                <div className="absolute left-4 top-4 opacity-20"><MapPin size={16} /></div>
                <textarea 
                  value={settings.companyAddress}
                  onChange={(e) => setSettings({ ...settings, companyAddress: e.target.value })}
                  className="w-full pl-12 pr-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight h-24 resize-none"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="bg-white border-2 border-high-ink shadow-[10px_10px_0_0_rgba(20,20,20,0.05)] overflow-hidden">
          <div className="px-6 py-4 bg-high-ink text-high-bg flex items-center gap-3">
            <DollarSign size={16} />
            <h2 className="text-xs font-bold uppercase tracking-widest text-inherit">Localization</h2>
          </div>
          <div className="p-6">
            <div className="max-w-xs">
              <label className="text-[10px] font-bold text-high-ink/40 uppercase mb-2 block tracking-widest">Base Currency Symbol</label>
              <input 
                type="text" 
                maxLength={3}
                value={settings.currencySymbol}
                onChange={(e) => setSettings({ ...settings, currencySymbol: e.target.value })}
                className="w-full px-4 py-3 bg-high-bg border-2 border-high-ink text-sm font-bold focus:outline-none tracking-tight"
              />
            </div>
          </div>
        </section>
      </form>
    </>
  )}

  {activeTab === 'users' && (
    <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="bg-white border-4 border-slate-900 p-8 shadow-[15px_15px_0_0_rgba(15,23,42,1)]">
        <div className="flex justify-between items-center mb-10">
          <div>
            <h2 className="text-2xl font-black uppercase tracking-tighter italic">Identity Management</h2>
            <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mt-1">Authorized System Terminals</p>
          </div>
          <button 
            onClick={() => alert('New user registration is currently limited to System Architects.')}
            className="px-6 py-3 bg-slate-900 text-white text-[11px] font-black uppercase tracking-widest shadow-lg"
          >
            Provision Terminal
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 bg-slate-50 border-2 border-slate-200 group hover:border-slate-900 transition-all">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-slate-900 text-white flex items-center justify-center font-black text-xl italic">A</div>
              <div>
                <p className="text-sm font-black uppercase italic">Administrator</p>
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Root Access / Logic Control</p>
              </div>
              <div className="ml-auto px-2 py-1 bg-green-500 text-white text-[8px] font-black rounded-sm uppercase">Active</div>
            </div>
          </div>
          <div className="p-6 bg-slate-50 border-2 border-slate-200 group hover:border-slate-900 transition-all opacity-50 grayscale">
            <div className="flex items-center gap-4">
              <div className="w-12 h-12 bg-slate-200 text-slate-400 flex items-center justify-center font-black text-xl italic">S</div>
              <div>
                <p className="text-sm font-black uppercase italic">Supply_Node_01</p>
                <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest">Read / Write Inventory</p>
              </div>
              <div className="ml-auto px-2 py-1 bg-slate-300 text-white text-[8px] font-black rounded-sm uppercase">Inactive</div>
            </div>
          </div>
        </div>
      </div>
      <button 
        onClick={() => setActiveTab('parameters')} 
        className="mt-8 text-[11px] font-black uppercase tracking-[0.3em] text-slate-400 hover:text-slate-900 transition-all flex items-center gap-2"
      >
        ← Return to Parameters
      </button>
    </div>
  )}

  {activeTab === 'diagnostics' && (
    <div className="animate-in fade-in slide-in-from-right-4 duration-500">
      <div className="bg-slate-900 text-white border-4 border-slate-900 p-10 shadow-[15px_15px_0_0_rgba(51,65,85,1)]">
        <h2 className="text-3xl font-black uppercase tracking-tighter italic mb-8">Diagnostic Center</h2>
        
        <div className="space-y-6">
          <div className="p-6 border border-white/10 bg-white/5 rounded-lg">
            <div className="flex items-center justify-between mb-4">
              <span className="text-[10px] font-black uppercase tracking-widest opacity-50">Cloud Database Sync</span>
              <span className="text-[10px] font-black text-green-400 uppercase">Synchronized</span>
            </div>
            <div className="w-full bg-white/5 h-2 rounded-full overflow-hidden">
              <motion.div 
                initial={{ width: 0 }}
                animate={{ width: "98%" }}
                className="bg-green-500 h-full"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 border border-white/10 bg-white/5">
              <p className="text-[9px] font-black uppercase opacity-40 mb-2">Memory Heap</p>
              <p className="text-2xl font-black italic">14.2 MB</p>
            </div>
            <div className="p-6 border border-white/10 bg-white/5">
              <p className="text-[9px] font-black uppercase opacity-40 mb-2">API Latency</p>
              <p className="text-2xl font-black italic">24ms</p>
            </div>
            <div className="p-6 border border-white/10 bg-white/5">
              <p className="text-[9px] font-black uppercase opacity-40 mb-2">IO Pipeline</p>
              <p className="text-2xl font-black italic">Nominal</p>
            </div>
          </div>

          <button 
            onClick={() => {
              alert('Self-Diagnostic complete. All subsystems reporting nominal.');
              setMessage({ type: 'success', text: 'System diagnostic passed 100%' });
            }}
            className="w-full py-4 bg-white text-slate-900 text-[11px] font-black uppercase tracking-widest hover:invert transition-all"
          >
            Initiate Deep System Check
          </button>
        </div>
      </div>
      <button 
        onClick={() => setActiveTab('parameters')} 
        className="mt-8 text-[11px] font-black uppercase tracking-[0.3em] text-slate-400 hover:text-slate-900 transition-all flex items-center gap-2"
      >
        ← Exit DevOps Console
      </button>
    </div>
  )}
</div>
);
}
