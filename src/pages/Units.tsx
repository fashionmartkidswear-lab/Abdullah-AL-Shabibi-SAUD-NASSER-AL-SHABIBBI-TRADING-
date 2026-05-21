import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Ruler, RefreshCw, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { handleFirestoreError, OperationType } from '../lib/utils';

interface Unit {
  id: string;
  name: string;
}

export function Units() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUnit, setEditingUnit] = useState<Unit | null>(null);
  const [formData, setFormData] = useState({ name: '' });
  const [loading, setLoading] = useState(true);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'units'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Unit));
      setUnits(data);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'units');
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingUnit) {
        await updateDoc(doc(db, 'units', editingUnit.id), formData);
      } else {
        await addDoc(collection(db, 'units'), formData);
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingUnit ? OperationType.UPDATE : OperationType.CREATE, 'units');
    }
  };

  const openModal = (unit?: Unit) => {
    if (unit) {
      setEditingUnit(unit);
      setFormData({ name: unit.name });
    } else {
      setEditingUnit(null);
      setFormData({ name: '' });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingUnit(null);
  };

  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const filteredUnits = units.filter(u => 
    u.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-2xl mx-auto p-4 md:p-6 w-full">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold text-[#141414] tracking-tighter uppercase italic">Measurement Units</h1>
          <p className="text-sm font-medium text-[#141414]/50 italic">ASSET METRICS & DIMENSIONS</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="flex items-center gap-2 bg-[#141414] text-white px-6 py-3 rounded-xl text-xs font-bold hover:scale-105 transition-all shadow-lg shadow-black/10 cursor-pointer"
        >
          <Plus size={16} />
          ADD NEW UNIT
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#141414]/5 flex items-center gap-4 bg-[#141414]/2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={16} />
            <input 
              type="text" 
              placeholder="Search units..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-[#141414]/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#141414]/5"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="bg-[#141414]/2 border-b border-[#141414]/5">
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/40">Unit Name / Symbol</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/40 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141414]/5">
              {loading ? (
                 <tr>
                    <td colSpan={2} className="px-6 py-20 text-center">
                      <RefreshCw size={24} className="animate-spin inline-block opacity-20" />
                    </td>
                 </tr>
              ) : filteredUnits.map((unit) => (
                <tr key={unit.id} className="hover:bg-[#141414]/2 transition-colors group">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center text-orange-600">
                        <Ruler size={14} />
                      </div>
                      <span className="text-sm font-bold text-[#141414] uppercase">{unit.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => openModal(unit)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer">
                        <Edit2 size={16} />
                      </button>
                      <button onClick={() => handleDelete(unit.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filteredUnits.length === 0 && (
                <tr>
                  <td colSpan={2} className="px-6 py-10 text-center opacity-30 italic text-sm">No units found</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <AnimatePresence>
        {deleteConfirmId && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => setDeleteConfirmId(null)} 
              className="absolute inset-x-0 inset-y-0 bg-[#141414]/40 backdrop-blur-sm fixed" 
            />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }} 
              animate={{ scale: 1, opacity: 1, y: 0 }} 
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-[#141414]/10 z-50"
            >
              <div className="bg-red-600 p-6 flex justify-between items-center text-white">
                <div className="flex items-center gap-3">
                  <AlertCircle size={24} className="text-white animate-pulse" />
                  <div>
                    <h2 className="text-lg font-bold uppercase italic">Confirm Deletion</h2>
                    <p className="text-[10px] font-mono text-white/50 italic">DIMENSION_DELETE</p>
                  </div>
                </div>
                <button onClick={() => setDeleteConfirmId(null)} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <div className="p-8 space-y-4">
                <p className="text-sm font-semibold text-[#141414]/85">
                  Are you absolutely sure you want to permanently delete this measurement unit?
                </p>
                <div className="text-xs text-red-600 bg-red-50 p-3 rounded-xl border border-red-200">
                  ⚠️ This action cannot be undone. Items referring to this unit will keep the text label, but it will be removed from future master catalogs.
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button" 
                    onClick={() => setDeleteConfirmId(null)} 
                    className="flex-1 py-3 text-xs font-bold uppercase bg-zinc-100 hover:bg-zinc-200 text-[#141414] transition-colors cursor-pointer rounded-xl"
                  >
                    Discard
                  </button>
                  <button 
                    type="button" 
                    onClick={async () => {
                      const idToDelete = deleteConfirmId;
                      setDeleteConfirmId(null);
                      try {
                        await deleteDoc(doc(db, 'units', idToDelete));
                      } catch (error) {
                        handleFirestoreError(error, OperationType.DELETE, `units/${idToDelete}`);
                      }
                    }} 
                    className="flex-1 py-3 text-xs font-bold uppercase bg-red-600 hover:bg-red-700 text-white transition-all cursor-pointer rounded-xl border-2 border-red-600 shadow-md shadow-red-600/15"
                  >
                    Delete Unit
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeModal} className="absolute inset-0 bg-[#141414]/40 backdrop-blur-sm" />
            <motion.div 
              initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }}
              className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl overflow-hidden border border-[#141414]/10"
            >
              <div className="bg-[#141414] p-6 flex justify-between items-center text-white">
                <div className="flex items-center gap-3">
                  <Ruler size={24} className="text-orange-400" />
                  <div>
                    <h2 className="text-lg font-bold uppercase italic">{editingUnit ? 'Edit Metric' : 'New Metric Unit'}</h2>
                    <p className="text-[10px] font-mono text-white/40 italic">DIMENSION_NODE</p>
                  </div>
                </div>
                <button onClick={closeModal} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-6">
                <div>
                  <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Unit Name (e.g. PCS, KG, BOX)</label>
                  <input 
                    autoFocus required type="text" value={formData.name} onChange={(e) => setFormData({ name: e.target.value })}
                    className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#141414]/5"
                    placeholder="Enter unit name..."
                  />
                </div>

                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={closeModal} className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414]/5 text-[#141414] hover:bg-[#141414]/10 transition-colors uppercase cursor-pointer">Discard</button>
                  <button type="submit" className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414] text-white hover:bg-[#141414]/90 shadow-lg shadow-black/20 transition-all uppercase cursor-pointer">Save Unit</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
