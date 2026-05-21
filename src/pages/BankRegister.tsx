import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy, limit } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Landmark, ArrowUpCircle, ArrowDownCircle, Info } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';

interface Transaction {
  id: string;
  type: 'deposit' | 'withdrawal' | 'transfer';
  description: string;
  amount: number;
  date: string;
  reference?: string;
  account: string;
}

export function BankRegister() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [formData, setFormData] = useState({
    type: 'deposit' as const,
    description: '',
    amount: 0,
    date: new Date().toISOString().split('T')[0],
    reference: '',
    account: 'Primary Bank'
  });

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'bank_transactions'), orderBy('date', 'desc'), limit(500));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Transaction));
      setTransactions(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'bank_transactions');
    });
    return () => unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingTx) {
        await updateDoc(doc(db, 'bank_transactions', editingTx.id), formData);
      } else {
        await addDoc(collection(db, 'bank_transactions'), {
          ...formData,
          createdAt: new Date().toISOString()
        });
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingTx ? OperationType.UPDATE : OperationType.CREATE, 'bank_transactions');
    }
  };

  const openModal = (tx?: Transaction) => {
    if (tx) {
      setEditingTx(tx);
      setFormData({
        type: tx.type,
        description: tx.description,
        amount: tx.amount,
        date: tx.date,
        reference: tx.reference || '',
        account: tx.account
      });
    } else {
      setEditingTx(null);
      setFormData({
        type: 'deposit',
        description: '',
        amount: 0,
        date: new Date().toISOString().split('T')[0],
        reference: '',
        account: 'Primary Bank'
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingTx(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'bank_transactions', id));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `bank_transactions/${id}`);
    }
  };

  const filteredTxs = transactions.filter(t => 
    t.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.reference?.toLowerCase().includes(searchTerm.toLowerCase()) ||
    t.account.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const totalBalance = transactions.reduce((sum, t) => {
    const amount = t.amount || 0;
    return t.type === 'deposit' ? sum + amount : sum - amount;
  }, 0);

  return (
    <div className="h-full flex flex-col p-6 overflow-hidden">
      <div className="flex justify-between items-end mb-8 shrink-0">
        <div>
          <h1 className="text-[20px] font-bold tracking-tighter uppercase italic serif-italic">Bank & Cash Register</h1>
          <p className="text-[8px] font-bold opacity-40 uppercase tracking-widest mt-1">Liquidity Monitoring & Treasury Ledger Node</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="flex items-center gap-2 bg-high-ink text-high-bg px-5 py-3 border-2 border-high-ink text-[11px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer shadow-lg"
        >
          <Plus size={16} />
          Append Transaction [+]
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-6 shrink-0">
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Current Liquid Balance</p>
          <p className={cn(
            "text-3xl font-bold mono",
            totalBalance >= 0 ? "text-green-700" : "text-red-700"
          )}>{formatCurrency(totalBalance)}</p>
          <div className="mt-2 flex items-center gap-2 text-[10px] font-bold opacity-40 uppercase tracking-tighter">
            <Landmark size={12} />
            TREASURY_STATUS_REPORT
          </div>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Period Inflow</p>
          <p className="text-3xl font-bold text-green-600 mono">
            {formatCurrency(filteredTxs.filter(t => t.type === 'deposit').reduce((s, t) => s + (t.amount || 0), 0))}
          </p>
          <p className="mt-2 text-[9px] font-bold opacity-30 tracking-widest">TOTAL_DEPOSITS_REGISTERED</p>
        </div>
        <div className="bg-high-sidebar p-6 border-2 border-high-ink">
          <p className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1">Period Outflow</p>
          <p className="text-3xl font-bold text-red-600 mono">
            {formatCurrency(filteredTxs.filter(t => t.type !== 'deposit').reduce((s, t) => s + (t.amount || 0), 0))}
          </p>
          <p className="mt-2 text-[9px] font-bold opacity-30 tracking-widest">TOTAL_ADJUSTMENTS_LOGGED</p>
        </div>
      </div>

      <div className="bg-high-bg border-2 border-high-ink flex-1 flex flex-col overflow-hidden">
        <div className="h-12 border-b border-high-ink flex items-center gap-0 bg-high-sidebar shrink-0">
          <div className="relative h-full flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 opacity-30" size={14} />
            <input 
              type="text" 
              placeholder="Query Register by Description, Account, Ref..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-full pl-10 pr-4 bg-transparent text-xs font-bold focus:outline-none focus:bg-white/50 transition-all uppercase tracking-tight"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-high-pane">
              <tr className="border-b border-high-ink">
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Timestamp</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Identity</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60">Transaction Descriptor</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Magnitude</th>
                <th className="px-6 py-3 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-high-line">
              {filteredTxs.map((tx) => (
                <tr key={tx.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4 mono text-xs font-bold opacity-60">
                    {tx.date}
                  </td>
                  <td className="px-6 py-4">
                    <span className="bg-slate-200 text-slate-700 px-2 py-0.5 rounded text-[9px] font-black uppercase tracking-widest">
                      {tx.account}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <div className="flex items-center gap-2">
                        {tx.type === 'deposit' ? (
                          <ArrowUpCircle size={14} className="text-green-600" />
                        ) : (
                          <ArrowDownCircle size={14} className="text-red-600" />
                        )}
                        <span className="text-xs font-bold uppercase tracking-tighter">{tx.description}</span>
                      </div>
                      {tx.reference && (
                        <span className="text-[9px] opacity-40 font-mono mt-0.5 ml-6">REF: {tx.reference}</span>
                      )}
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <span className={cn(
                      "mono text-sm font-bold",
                      tx.type === 'deposit' ? "text-green-700 font-bold" : "text-red-700 font-bold"
                    )}>
                      {tx.type === 'deposit' ? '+' : '-'}{formatCurrency(tx.amount)}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-1">
                      {deleteConfirmId === tx.id ? (
                        <div className="flex items-center gap-1 bg-red-50 p-1 border border-red-200">
                          <button 
                            onClick={() => handleDelete(tx.id)}
                            className="bg-red-700 text-white px-2 py-1 hover:bg-red-800 transition-all cursor-pointer text-[9px] font-bold uppercase"
                          >
                            YES
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(null)}
                            className="bg-slate-200 text-slate-800 px-2 py-1 hover:bg-slate-300 transition-all cursor-pointer text-[9px] font-bold uppercase"
                          >
                            NO
                          </button>
                        </div>
                      ) : (
                        <>
                          <button 
                            onClick={() => openModal(tx)}
                            className="bg-high-ink text-high-bg p-1.5 hover:invert transition-all cursor-pointer"
                          >
                            <Edit2 size={12} />
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(tx.id)}
                            className="bg-red-700 text-white p-1.5 hover:bg-red-600 transition-all cursor-pointer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filteredTxs.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-6 py-20 text-center">
                    <div className="flex flex-col items-center justify-center opacity-10 gap-4">
                      <Landmark size={48} strokeWidth={1} />
                      <p className="mono text-[10px] font-bold uppercase tracking-widest">Register contains zero active records</p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-0">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={closeModal}
              className="absolute inset-0 bg-high-ink/40 backdrop-blur-[2px]"
            />
            <motion.div 
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-high-sidebar border-2 border-high-ink shadow-[20px_20px_0_0_rgba(20,20,20,0.1)]"
            >
              <div className="bg-high-ink p-4 flex justify-between items-center text-high-bg">
                <h2 className="text-lg font-bold uppercase italic serif-italic">
                  {editingTx ? 'Protocol Correction' : 'Asset Adjustment'}
                </h2>
                <button onClick={closeModal} className="cursor-pointer hover:rotate-180 transition-transform">
                  <X size={20} strokeWidth={3} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Type</label>
                    <select 
                      value={formData.type}
                      onChange={(e) => setFormData({...formData, type: e.target.value as any})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-[11px] font-bold uppercase focus:bg-white focus:outline-none transition-all"
                    >
                      <option value="deposit">Deposit (+)</option>
                      <option value="withdrawal">Withdrawal (-)</option>
                      <option value="transfer">Transfer (Adj)</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Date</label>
                    <input 
                      type="date" 
                      required
                      value={formData.date}
                      onChange={(e) => setFormData({...formData, date: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Description</label>
                  <input 
                    type="text" 
                    required
                    value={formData.description}
                    onChange={(e) => setFormData({...formData, description: e.target.value})}
                    className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm font-bold uppercase focus:bg-white focus:outline-none placeholder:opacity-30"
                    placeholder="TRANSACTION_DESCRIPTION"
                  />
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Magnitude (OMR)</label>
                    <input 
                      type="number" 
                      step="0.001"
                      required
                      value={formData.amount}
                      onChange={(e) => setFormData({...formData, amount: Number(e.target.value)})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Reference</label>
                    <input 
                      type="text" 
                      value={formData.reference}
                      onChange={(e) => setFormData({...formData, reference: e.target.value})}
                      className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none placeholder:opacity-30 uppercase"
                      placeholder="CHQ_OR_UTR_ID"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1 block">Account Channel</label>
                  <input 
                    type="text" 
                    required
                    value={formData.account}
                    onChange={(e) => setFormData({...formData, account: e.target.value})}
                    className="w-full px-3 py-2.5 bg-white/50 border border-high-ink text-sm font-bold focus:bg-white focus:outline-none uppercase"
                    placeholder="BANK_NAME_OR_CASH_TYPE"
                  />
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={closeModal}
                    className="flex-1 py-3 border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer"
                  >
                    Abort_Session
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 py-3 bg-high-ink text-high-bg border-2 border-high-ink text-[10px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer"
                  >
                    Commit_Data
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
