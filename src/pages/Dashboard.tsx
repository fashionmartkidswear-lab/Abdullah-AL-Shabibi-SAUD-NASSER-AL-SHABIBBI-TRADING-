import React, { useState, useEffect } from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  AlertTriangle, 
  ArrowUpRight, 
  Plus, 
  FileText,
  UserPlus,
  PackagePlus,
  DollarSign,
  ShoppingCart,
  Receipt,
  Package,
  Truck,
  Database
} from 'lucide-react';
import { collection, onSnapshot, query, where, limit, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { formatCurrency, cn } from '../lib/utils';
import { motion } from 'motion/react';

const StatCard = ({ label, value, trend, colorClass = '', icon: Icon }: { label: string; value: string; trend?: string; colorClass?: string; icon: React.ElementType }) => (
  <div className="border-r border-b border-high-line p-4 flex flex-col justify-center bg-high-bg overflow-hidden relative group hover:bg-high-pane transition-colors">
    <div className="flex justify-between items-start mb-2">
      <span className="text-[10px] font-bold uppercase opacity-60 tracking-widest">{label}</span>
      <Icon size={14} className={cn("opacity-20 group-hover:opacity-100 transition-opacity", colorClass)} />
    </div>
    <div className="flex items-baseline gap-2">
      <span className={cn("mono text-2xl font-bold leading-none tracking-tighter", colorClass)}>{value}</span>
      {trend && <span className="text-[10px] font-bold text-green-700 opacity-60">{trend}</span>}
    </div>
  </div>
);

export function Dashboard({ setView }: { setView: (v: string) => void }) {
  const [stats, setStats] = useState({
    todaySales: 0,
    todayPurchase: 0,
    receivables: 0,
    payables: 0,
    stockCount: 0,
    lowStock: 0
  });

  const [recentTransactions, setRecentTransactions] = useState<any[]>([]);

  useEffect(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayStr = today.toISOString();

    // Sales Stats
    const qS = query(collection(db, 'invoices'), where('createdAt', '>=', todayStr));
    const unsubSales = onSnapshot(qS, (snap) => {
      const total = snap.docs.reduce((acc, doc) => acc + (doc.data().total || 0), 0);
      setStats(prev => ({ ...prev, todaySales: total }));
    });

    // Purchase Stats
    const qP = query(collection(db, 'purchases'), where('createdAt', '>=', todayStr));
    const unsubPur = onSnapshot(qP, (snap) => {
      const total = snap.docs.reduce((acc, doc) => acc + (doc.data().total || 0), 0);
      setStats(prev => ({ ...prev, todayPurchase: total }));
    });

    // Receivables
    const unsubCust = onSnapshot(collection(db, 'customers'), (snap) => {
      const total = snap.docs.reduce((acc, doc) => acc + Math.max(0, doc.data().currentBalance || 0), 0);
      setStats(prev => ({ ...prev, receivables: total }));
    });

    // Payables
    const unsubSupp = onSnapshot(collection(db, 'suppliers'), (snap) => {
      const total = snap.docs.reduce((acc, doc) => acc + Math.max(0, doc.data().currentBalance || 0), 0);
      setStats(prev => ({ ...prev, payables: total }));
    });

    // Inventory
    const unsubItems = onSnapshot(collection(db, 'items'), (snap) => {
      const count = snap.size;
      const low = snap.docs.filter(d => (d.data().currentStock || 0) <= (d.data().minStock || 5)).length;
      setStats(prev => ({ ...prev, stockCount: count, lowStock: low }));
    });

    // Recent Transactions (Global ledger)
    const qT = query(collection(db, 'transactions'), orderBy('date', 'desc'), limit(20));
    const unsubTx = onSnapshot(qT, (snap) => {
      setRecentTransactions(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });

    return () => {
      unsubSales(); unsubPur(); unsubCust(); unsubSupp(); unsubItems(); unsubTx();
    };
  }, []);

  return (
    <div className="h-full flex flex-col bg-high-bg">
      <div className="grid grid-cols-4 grid-rows-[100px] gap-0 border-b-2 border-high-ink shrink-0">
        <StatCard label="Today's Sales" value={formatCurrency(stats.todaySales)} icon={TrendingUp} colorClass="text-blue-700" />
        <StatCard label="Today's Purchase" value={formatCurrency(stats.todayPurchase)} icon={ShoppingCart} colorClass="text-high-ink" />
        <StatCard label="Total Receivables" value={formatCurrency(stats.receivables)} icon={DollarSign} colorClass="text-green-700" />
        <StatCard label="Total Payables" value={formatCurrency(stats.payables)} icon={ArrowUpRight} colorClass="text-red-700" />
      </div>

      <div className="flex-1 grid grid-cols-4 gap-0 min-h-0 border-b-2 border-high-ink">
        <div className="col-span-3 flex flex-col border-r border-high-line overflow-hidden">
          <div className="h-10 bg-high-pane border-b border-high-line flex items-center justify-between px-4 shrink-0">
            <span className="text-xs font-bold uppercase tracking-widest flex items-center gap-2">
              <Database size={14}/> Recent Ledger Flows
            </span>
            <span className="mono text-[9px] opacity-40 uppercase">Real-Time Sync [ ACTIVE ]</span>
          </div>
          
          <div className="flex-1 overflow-y-auto custom-scrollbar bg-high-bg font-mono">
            <div className="grid grid-cols-[120px_1fr_120px_100px] border-b border-high-line text-[9px] font-black uppercase tracking-widest py-2 px-6 opacity-30 sticky top-0 bg-high-bg z-10">
              <div>Reference</div>
              <div>Particulars / Description</div>
              <div className="text-right pr-6">Amount</div>
              <div className="text-center">Flow</div>
            </div>
            
            {recentTransactions.map((tx) => (
              <div key={tx.id} className="grid grid-cols-[120px_1fr_120px_100px] border-b border-high-line py-3 px-6 text-[11px] font-bold items-center hover:bg-high-pane transition-colors group">
                <div className="opacity-40">{tx.reference || 'N/A'}</div>
                <div className="truncate pr-4 uppercase">{tx.description}</div>
                <div className="text-right pr-6 font-black">{formatCurrency(tx.amount)}</div>
                <div className="flex justify-center">
                  <span className={cn(
                    "text-[8px] font-black px-2 py-0.5 rounded-sm uppercase tracking-widest border",
                    tx.type === 'debit' ? "bg-red-50 text-red-700 border-red-200" : "bg-green-50 text-green-700 border-green-200"
                  )}>
                    {tx.type}
                  </span>
                </div>
              </div>
            ))}

            {recentTransactions.length === 0 && (
              <div className="h-full flex items-center justify-center py-20 opacity-10">
                <p className="text-xs uppercase font-black tracking-[0.5em]">No Terminal Activity</p>
              </div>
            )}
          </div>
        </div>

        <div className="col-span-1 bg-high-alert flex flex-col min-h-0 overflow-hidden">
          <div className="h-10 bg-high-pane border-b border-high-line flex items-center px-4 shrink-0 font-bold uppercase text-xs tracking-widest">
            Inventory Terminal
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-6 space-y-6">
            <div className="p-4 bg-high-bg border-l-4 border-red-600 shadow-sm">
               <div className="flex justify-between items-start mb-2">
                 <span className="text-[10px] font-black text-red-600 uppercase">Critical Depletion</span>
                 <AlertTriangle size={14} className="text-red-600" />
               </div>
               <p className="text-xl font-black text-high-ink tracking-tighter">{stats.lowStock}</p>
               <p className="text-[10px] font-bold opacity-40 uppercase italic">Items below reorder point</p>
            </div>

            <div className="p-4 bg-high-bg border-l-4 border-high-ink shadow-sm">
               <div className="flex justify-between items-start mb-2">
                 <span className="text-[10px] font-black opacity-30 uppercase">SKU Count</span>
                 <Package size={14} className="opacity-30" />
               </div>
               <p className="text-xl font-black text-high-ink tracking-tighter">{stats.stockCount}</p>
               <p className="text-[10px] font-bold opacity-40 uppercase italic">Registered catalog entries</p>
            </div>

            <div className="p-4 bg-high-bg border-l-4 border-blue-600 shadow-sm">
               <div className="flex justify-between items-start mb-2">
                 <span className="text-[10px] font-black text-blue-600 uppercase">System Integrity</span>
                 <Database size={14} className="text-blue-600" />
               </div>
               <p className="text-xl font-black text-blue-900 tracking-tighter">SECURED</p>
               <p className="text-[10px] font-bold opacity-40 uppercase italic">Firestore Connection Active</p>
            </div>
          </div>
        </div>
      </div>

      <div className="shrink-0 bg-high-pane flex items-center px-6 gap-6 py-4 overflow-x-auto no-scrollbar">
        <div className="serif-italic text-sm opacity-60 whitespace-nowrap">Rapid Actions:</div>
        <div className="flex gap-4">
          <button onClick={() => setView('new-invoice')} className="whitespace-nowrap border-2 border-high-ink bg-high-bg px-5 py-2 text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer">
            Sales Invoice [+]
          </button>
          <button onClick={() => setView('new-purchase')} className="whitespace-nowrap border-2 border-high-ink bg-high-bg px-5 py-2 text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer">
            Purchase Entry [+]
          </button>
          <button onClick={() => setView('items')} className="whitespace-nowrap border-2 border-high-ink bg-high-bg px-5 py-2 text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer">
            Catalog Manager
          </button>
          <button onClick={() => setView('customers')} className="whitespace-nowrap border-2 border-high-ink bg-high-bg px-5 py-2 text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer">
            Customer Hub
          </button>
          <button onClick={() => setView('suppliers')} className="whitespace-nowrap border-2 border-high-ink bg-high-bg px-5 py-2 text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer">
            Supplier Suite
          </button>
        </div>
      </div>
    </div>
  );
}

