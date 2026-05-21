import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Tags, RefreshCw, Bookmark, AlertCircle } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { handleFirestoreError, OperationType } from '../lib/utils';

interface Brand {
  id: string;
  name: string;
}

export function Brands() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState<Brand | null>(null);
  const [formData, setFormData] = useState({ name: '' });
  const [loading, setLoading] = useState(true);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    const q = query(collection(db, 'brands'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Brand));
      setBrands(data);
      setLoading(false);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'brands');
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      if (editingBrand) {
        await updateDoc(doc(db, 'brands', editingBrand.id), formData);
      } else {
        await addDoc(collection(db, 'brands'), formData);
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingBrand ? OperationType.UPDATE : OperationType.CREATE, 'brands');
    }
  };

  const openModal = (brand?: Brand) => {
    if (brand) {
      setEditingBrand(brand);
      setFormData({ name: brand.name });
    } else {
      setEditingBrand(null);
      setFormData({ name: '' });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingBrand(null);
  };

  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const filteredBrands = brands.filter(b => 
    b.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  return (
    <div className="space-y-6 max-w-2xl mx-auto p-4 md:p-6 w-full">
      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold text-[#141414] tracking-tighter uppercase italic">Brands</h1>
          <p className="text-sm font-medium text-[#141414]/50 italic">BRAND IDENTITY REPOSITORY</p>
        </div>
        <button 
          onClick={() => openModal()}
          className="flex items-center gap-2 bg-[#141414] text-white px-6 py-3 rounded-xl text-xs font-bold hover:scale-105 transition-all shadow-lg shadow-black/10 cursor-pointer uppercase"
        >
          <Plus size={16} />
          Add New Brand
        </button>
      </div>

      <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-[#141414]/5 flex items-center gap-4 bg-[#141414]/2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={16} />
            <input 
              type="text" 
              placeholder="Search brands..." 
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
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/40">Brand Name</th>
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
              ) : filteredBrands.map((brand) => (
                <tr key={brand.id} className="hover:bg-[#141414]/2 transition-colors group">
                  <td className="px-6 py-4">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-orange-50 flex items-center justify-center text-orange-600">
                        <Bookmark size={14} />
                      </div>
                      <span className="text-sm font-bold text-[#141414] uppercase">{brand.name}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      <button onClick={() => openModal(brand)} className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer">
                        <Edit2 size={16} />
                      </button>
                      <button onClick={() => handleDelete(brand.id)} className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer">
                        <Trash2 size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {!loading && filteredBrands.length === 0 && (
                <tr>
                  <td colSpan={2} className="px-6 py-10 text-center opacity-30 italic text-sm">No brands found</td>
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
                    <p className="text-[10px] font-mono text-white/50 italic">BRAND_DELETE</p>
                  </div>
                </div>
                <button onClick={() => setDeleteConfirmId(null)} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <div className="p-8 space-y-4">
                <p className="text-sm font-semibold text-[#141414]/85">
                  Are you absolutely sure you want to permanently delete this brand?
                </p>
                <p className="text-xs text-red-600 bg-red-50 p-3 rounded-xl border border-red-200">
                  ⚠️ Items linked to this brand will remain, but the brand label might become invalid.
                </p>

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
                        await deleteDoc(doc(db, 'brands', idToDelete));
                      } catch (error) {
                        handleFirestoreError(error, OperationType.DELETE, `brands/${idToDelete}`);
                      }
                    }} 
                    className="flex-1 py-3 text-xs font-bold uppercase bg-red-600 hover:bg-red-700 text-white transition-all cursor-pointer rounded-xl border-2 border-red-600 shadow-md shadow-red-600/15"
                  >
                    Delete Brand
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
                  <Bookmark size={24} className="text-orange-400" />
                  <div>
                    <h2 className="text-lg font-bold uppercase italic">{editingBrand ? 'Edit Brand' : 'New Brand'}</h2>
                    <p className="text-[10px] font-mono text-white/40 italic">BRAND_NODE</p>
                  </div>
                </div>
                <button onClick={closeModal} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-6">
                <div>
                  <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Brand Name</label>
                  <input 
                    autoFocus required type="text" value={formData.name} onChange={(e) => setFormData({ name: e.target.value })}
                    className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none focus:ring-2 focus:ring-[#141414]/5"
                    placeholder="Enter brand name..."
                  />
                </div>

                <div className="flex gap-4 pt-4">
                  <button type="button" onClick={closeModal} className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414]/5 text-[#141414] hover:bg-[#141414]/10 transition-colors uppercase cursor-pointer">Discard</button>
                  <button type="submit" className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414] text-white hover:bg-[#141414]/90 shadow-lg shadow-black/20 transition-all uppercase cursor-pointer">Save Brand</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
