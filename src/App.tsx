import React, { useState } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { Sidebar } from './components/layout/Sidebar';
import { LogIn, Bell, Search, Calendar, User, Clock } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Dashboard } from './pages/Dashboard';
import { Customers } from './pages/Customers';
import { Suppliers } from './pages/Suppliers';
import { Items } from './pages/Items';
import { NewInvoice } from './pages/NewInvoice';
import { NewPurchase } from './pages/NewPurchase';
import { InvoiceHistory } from './pages/InvoiceHistory';
import { DeliveryNotes } from './pages/DeliveryNotes';
import { PurchaseHistory } from './pages/PurchaseHistory';
import { Returns } from './pages/Returns';
import { Quotations } from './pages/Quotations';
import { Settings } from './pages/Settings';
import { Categories } from './pages/Categories';
import { Brands } from './pages/Brands';
import { Units } from './pages/Units';
import { PurchaseReturns } from './pages/PurchaseReturns';
import { FinancialNotes } from './pages/FinancialNotes';
import { Receivables } from './pages/Receivables';
import { Payables } from './pages/Payables';
import { ExpenseLog } from './pages/ExpenseLog';
import { BankRegister } from './pages/BankRegister';
import { Statements } from './pages/Statements';
import { AllReports } from './pages/AllReports';
import { ReceiptVoucher } from './pages/ReceiptVoucher';
import { PhysicalCount } from './pages/PhysicalCount';
import { StockAdjust } from './pages/StockAdjust';

function AppContent() {
  const { user, loading, signIn } = useAuth();
  const [view, setView] = useState('dashboard');
  const [email, setEmail] = useState('admin@offline.local');
  const [password, setPassword] = useState('');
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);

  React.useEffect(() => {
    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
  }, []);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F3') {
        e.preventDefault();
        const searchInput = document.querySelector('input[placeholder*="SEARCH"]') as HTMLInputElement;
        if (searchInput) {
          searchInput.focus();
          searchInput.select();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-high-bg">
        <div className="w-12 h-12 border-2 border-high-ink/20 border-t-high-ink rounded-full animate-spin mb-4" />
        <p className="mono text-[10px] uppercase tracking-widest animate-pulse opacity-50">INITIALIZING SYSTEMS...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="h-screen w-full flex flex-col items-center justify-center bg-high-bg p-6">
        <motion.div 
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="max-w-md w-full bg-[#DAD9D6] border-2 border-high-ink p-12 space-y-8"
        >
          <div className="text-center">
            <div className="w-16 h-16 bg-high-ink text-high-bg flex items-center justify-center font-bold text-3xl mx-auto mb-6">
              IQ
            </div>
            <h1 className="text-3xl font-bold tracking-tight uppercase">IQ TRADE ERP</h1>
            <p className="serif-italic text-sm opacity-60 mt-2 font-medium">Restricted Access Portal</p>
          </div>

          <div className="space-y-5">
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest opacity-60">Username / Email</label>
              <input 
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full bg-white/50 border-2 border-high-ink p-3 text-sm focus:outline-none focus:bg-white transition-all font-bold"
                placeholder="admin@offline.local"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-black uppercase tracking-widest opacity-60">Password</label>
              <input 
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full bg-white/50 border-2 border-high-ink p-3 text-sm focus:outline-none focus:bg-white transition-all font-bold"
                placeholder="••••••••"
                onKeyDown={(e) => e.key === 'Enter' && signIn(email, password)}
              />
            </div>
            
            <button
              onClick={() => signIn(email, password)}
              className="w-full flex items-center justify-center gap-3 bg-high-ink text-high-bg py-4 px-6 font-bold hover:invert transition-all active:scale-95 cursor-pointer border border-high-ink mt-2"
            >
              <LogIn size={20} />
              AUTHENTICATE & LOG IN
            </button>
            <div className="flex items-center gap-4 text-high-ink/20">
              <div className="flex-1 h-px bg-current" />
              <span className="text-[10px] font-bold uppercase tracking-widest opacity-40">System Security V2.4</span>
              <div className="flex-1 h-px bg-current" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-0 border-t border-high-ink/20 pt-8">
            <div className="p-4 border-r border-high-ink/10">
              <p className="text-[9px] font-bold opacity-40 uppercase mb-1">Node Status</p>
              <p className="text-xs font-bold text-green-700">ONLINE</p>
            </div>
            <div className="p-4 pl-8">
              <p className="text-[9px] font-bold opacity-40 uppercase mb-1">Encrypted</p>
              <p className="text-xs font-bold text-blue-700">TLS 1.3</p>
            </div>
          </div>
        </motion.div>
      </div>
    );
  }

  const renderView = () => {
    switch (view) {
      case 'dashboard': return <Dashboard setView={setView} />;
      case 'customers': return <Customers />;
      case 'suppliers': return <Suppliers />;
      case 'items': return <Items />;
      case 'categories': return <Categories />;
      case 'brands': return <Brands />;
      case 'units': return <Units />;
      case 'new-invoice': return <NewInvoice setView={setView} />;
      case 'sales-returns': return <Returns setView={setView} />;
      case 'sales-history': return <InvoiceHistory />;
      case 'delivery-notes': return <DeliveryNotes />;
      case 'new-purchase': return <NewPurchase setView={setView} />;
      case 'purchase-history': return <PurchaseHistory />;
      case 'purchase-returns': return <PurchaseReturns setView={setView} />;
      case 'debit-notes': return <FinancialNotes type="debit" setView={setView} />;
      case 'credit-notes': return <FinancialNotes type="credit" setView={setView} />;
      case 'quotations': return <Quotations />;
      case 'acc-receivable': return <Receivables />;
      case 'receipt-voucher': return <ReceiptVoucher />;
      case 'acc-payable': return <Payables />;
      case 'acc-expenses': return <ExpenseLog />;
      case 'acc-cash': return <BankRegister />;
      case 'statements': return <Statements />;
      case 'all-reports': return <AllReports />;
      case 'stock-physical': return <PhysicalCount />;
      case 'stock-adjust': return <StockAdjust />;
      case 'settings': return <Settings />;
      default: return (
        <div className="flex flex-col items-center justify-center h-full opacity-50 space-y-4">
          <Clock size={48} strokeWidth={1} />
          <div className="text-center">
            <h2 className="serif-italic text-2xl">Under Construction</h2>
            <p className="mono text-[10px] mt-2 font-bold uppercase tracking-widest">MODULE: {typeof view === 'string' ? view.toUpperCase() : 'UNKNOWN'}</p>
          </div>
        </div>
      );
    }
  };

  return (
    <div className="flex bg-high-bg h-screen overflow-hidden">
      <Sidebar currentView={view} setView={setView} />
      
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-[60px] border-b-2 border-high-ink bg-high-bg flex items-center justify-between px-6 shrink-0">
          <div className="flex items-center gap-6">
            <div className="serif-italic text-2xl font-bold tracking-tight">IQ TRADE COMPANY</div>
            <div className="h-8 w-px bg-high-ink/20" />
            <div className="hidden md:flex items-center gap-2 font-bold text-xs uppercase tracking-wider">
              <span className="opacity-40">Voucher Search:</span>
              <span className="bg-high-ink text-high-bg px-2 py-0.5 text-[10px] font-mono">[ F3 ]</span>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {deferredPrompt && (
              <button 
                onClick={async () => {
                  deferredPrompt.prompt();
                  const { outcome } = await deferredPrompt.userChoice;
                  if (outcome === 'accepted') setDeferredPrompt(null);
                }}
                className="hidden md:flex items-center gap-1.5 bg-high-ink text-high-bg px-3 py-1 font-bold text-[10px] uppercase tracking-widest hover:invert transition-colors"
              >
                INSTALL APP
              </button>
            )}
            <div className="hidden lg:flex items-center gap-3">
              <div className="flex items-center gap-1.5 mono text-[10px] opacity-60">
                <Calendar size={12} />
                <span>{new Date().toLocaleDateString('en-US', { dateStyle: 'short' }).replace(/\//g, '-')}</span>
              </div>
              <div className="flex items-center gap-1.5 mono text-[10px] opacity-60">
                <Clock size={12} />
                <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
            </div>
            <div className="text-[11px] font-bold border border-high-ink px-3 py-1 bg-high-bg">
              ADMINISTRATOR
            </div>
            <button className="p-1 text-high-ink hover:invert bg-high-ink hover:border-transparent text-high-bg border border-high-ink transition-colors cursor-pointer">
              <Bell size={18} />
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-hidden relative">
          <AnimatePresence mode="wait">
            <motion.div
              key={view}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="h-full"
            >
              {renderView()}
            </motion.div>
          </AnimatePresence>
        </main>

        <footer className="h-6 bg-high-ink text-high-bg mono text-[9px] flex items-center justify-between px-4 shrink-0 uppercase tracking-widest">
          <div>SYSTEM STATUS: ONLINE | DB: FIRESTORE_PROD | NODE: US-WEST-2</div>
          <div>USER: {user.displayName?.split(' ')[0].toUpperCase() || 'ADMIN'} | TERMINAL-ID: {Math.random().toString(36).substring(7).toUpperCase()} | {new Date().toISOString()}</div>
        </footer>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  );
}
