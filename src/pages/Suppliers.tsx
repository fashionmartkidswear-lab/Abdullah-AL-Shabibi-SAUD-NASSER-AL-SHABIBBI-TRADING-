import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Truck, Phone, Mail, FileText, FileSpreadsheet } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Supplier {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
  tinNumber?: string;
  currentBalance: number;
  createdAt: string;
}

export function Suppliers() {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState<Supplier | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    tinNumber: '',
    currentBalance: 0
  });

  // Excel import conflict resolution states
  interface SupplierConflict {
    existingSupplier: Supplier;
    newSupplierData: {
      name: string;
      email: string;
      phone: string;
      address: string;
      tinNumber: string;
      currentBalance: number;
      createdAt: string;
    };
  }
  const [excelConflicts, setExcelConflicts] = useState<SupplierConflict[]>([]);
  const [currentConflictIdx, setCurrentConflictIdx] = useState<number>(-1);
  const [importResults, setImportResults] = useState<{ imported: number; updated: number; skipped: number }>({ imported: 0, updated: 0, skipped: 0 });

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const phoneInputRef = React.useRef<HTMLInputElement>(null);
  const emailInputRef = React.useRef<HTMLInputElement>(null);
  const addressInputRef = React.useRef<HTMLTextAreaElement>(null);
  const tinNumberInputRef = React.useRef<HTMLInputElement>(null);
  const currentBalanceInputRef = React.useRef<HTMLInputElement>(null);

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  useEffect(() => {
    if (isModalOpen) {
      setTimeout(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      }, 50);
    }
  }, [isModalOpen]);

  useEffect(() => {
    const q = query(collection(db, 'suppliers'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Supplier));
      setSuppliers(data);
    }, (error) => handleFirestoreError(error, OperationType.LIST, 'suppliers'));

    return () => unsubscribe();
  }, []);

  const importFromExcel = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws) as any[];

        let importedCount = 0;
        let skippedCount = 0;
        const conflictsList: SupplierConflict[] = [];

        for (const row of data) {
          const name = row['Name'] || row['name'];
          const email = row['Gmail ID'] || row['gmail id'] || row['email'];
          const phone = row['Phone'] || row['phone'];
          const address = row['Address'] || row['address'];
          const tinNumber = row['VAT TIN No'] || row['vat tin no'];
          const balance = Number(row['Balance'] || row['balance'] || 0);

          if (!name) {
            skippedCount++;
            continue;
          }

          const existingSupplier = suppliers.find(s => 
            (s.name && s.name.toLowerCase().trim() === name.toLowerCase().trim()) || 
            (email && s.email && s.email.toLowerCase().trim() === email.toLowerCase().trim())
          );

          const newSupplierData = {
            name,
            email: email || '',
            phone: phone || '',
            address: address || '',
            tinNumber: tinNumber || '',
            currentBalance: balance,
            createdAt: new Date().toISOString()
          };

          if (existingSupplier) {
            conflictsList.push({
              existingSupplier,
              newSupplierData
            });
          } else {
            await addDoc(collection(db, 'suppliers'), newSupplierData);
            importedCount++;
          }
        }

        if (conflictsList.length > 0) {
          setExcelConflicts(conflictsList);
          setCurrentConflictIdx(0);
          setImportResults({ imported: importedCount, updated: 0, skipped: skippedCount });
        } else {
          alert(`Process Complete: ${importedCount} suppliers imported, ${skippedCount} skipped (invalid data).`);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
      } catch (error) {
        alert('Error parsing Excel file. Please ensure correct format.');
        console.error(error);
      }
    };
    reader.readAsBinaryString(file);
  };

  const resolveCurrentConflict = async (action: 'replace' | 'skip') => {
    if (currentConflictIdx < 0 || currentConflictIdx >= excelConflicts.length) return;
    const currentConflict = excelConflicts[currentConflictIdx];
    
    let updatedCountVal = importResults.updated;
    let skippedCountVal = importResults.skipped;

    if (action === 'replace') {
      try {
        await updateDoc(doc(db, 'suppliers', currentConflict.existingSupplier.id), {
          name: currentConflict.newSupplierData.name,
          email: currentConflict.newSupplierData.email,
          phone: currentConflict.newSupplierData.phone,
          address: currentConflict.newSupplierData.address,
          tinNumber: currentConflict.newSupplierData.tinNumber,
          currentBalance: currentConflict.newSupplierData.currentBalance,
        });
        updatedCountVal++;
      } catch (err) {
        console.error("Failed to replace supplier: ", err);
      }
    } else {
      skippedCountVal++;
    }

    const nextIdx = currentConflictIdx + 1;
    if (nextIdx < excelConflicts.length) {
      setCurrentConflictIdx(nextIdx);
      setImportResults({ ...importResults, updated: updatedCountVal, skipped: skippedCountVal });
    } else {
      alert(`Process Complete: Imported ${importResults.imported} brand-new records, Replaced ${updatedCountVal} duplicate records, and Skipped ${skippedCountVal} records.`);
      setExcelConflicts([]);
      setCurrentConflictIdx(-1);
    }
  };

  const exportToExcel = () => {
    const wsData = [
      ["SUPPLIER ENTITY MASTER REPORT"],
      [`Generated on: ${new Date().toLocaleString()}`],
      [],
      ['S.No', 'Name', 'VAT TIN No', 'Address', 'Gmail ID', 'Supplier ID', 'Phone', 'Balance']
    ];

    filteredSuppliers.forEach((s, index) => {
      wsData.push([
        index + 1,
        s.name,
        s.tinNumber || '---',
        s.address || '---',
        s.email || '---',
        s.id,
        s.phone || '---',
        s.currentBalance
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 7 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } }
    ];

    ws['!cols'] = [
      { wch: 5 }, { wch: 30 }, { wch: 20 }, { wch: 40 }, { wch: 25 },
      { wch: 25 }, { wch: 15 }, { wch: 15 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Suppliers");
    XLSX.writeFile(wb, "Supplier_Master_Report.xlsx");
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("SUPPLIER ENTITY MASTER REPORT", 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);
    
    const tableData = filteredSuppliers.map((s, index) => [
      index + 1,
      s.name,
      s.tinNumber || '---',
      s.address || '---',
      s.email || '---',
      s.id.substring(0, 8).toUpperCase()
    ]);

    autoTable(doc, {
      startY: 35,
      head: [['S.No', 'Name', 'VAT TIN No', 'Address', 'Gmail ID', 'Sup ID']],
      body: tableData,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] }
    });

    doc.save("Supplier_Master_Report.pdf");
  };

  const handleSubmit = async (e?: React.FormEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    try {
      if (!editingSupplier) {
        const isDuplicate = suppliers.some(s => {
          const nameMatch = s.name && formData.name && s.name.toLowerCase().trim() === formData.name.toLowerCase().trim();
          const emailMatch = formData.email && formData.email.trim() && s.email && s.email.toLowerCase().trim() === formData.email.toLowerCase().trim();
          return nameMatch || emailMatch;
        });
        if (isDuplicate) {
          alert('Error: A supplier with this name or email already exists.');
          return;
        }
      }

      if (editingSupplier) {
        await updateDoc(doc(db, 'suppliers', editingSupplier.id), formData);
      } else {
        await addDoc(collection(db, 'suppliers'), {
          ...formData,
          createdAt: new Date().toISOString()
        });
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingSupplier ? OperationType.UPDATE : OperationType.CREATE, editingSupplier ? `suppliers/${editingSupplier.id}` : 'suppliers');
    }
  };

  const openModal = (supplier?: Supplier) => {
    if (supplier) {
      setEditingSupplier(supplier);
      setFormData({
        name: supplier.name || '',
        email: supplier.email || '',
        phone: supplier.phone || '',
        address: supplier.address || '',
        tinNumber: supplier.tinNumber || '',
        currentBalance: supplier.currentBalance || 0
      });
    } else {
      setEditingSupplier(null);
      setFormData({ name: '', email: '', phone: '', address: '', tinNumber: '', currentBalance: 0 });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingSupplier(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'suppliers', id));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `suppliers/${id}`);
    }
  };

  const filteredSuppliers = suppliers.filter(s => {
    const term = searchTerm.toLowerCase().trim();
    if (!term) return true;
    return (
      (s.name && s.name.toLowerCase().includes(term)) ||
      (s.phone && String(s.phone).includes(term)) ||
      (s.email && s.email.toLowerCase().includes(term)) ||
      (s.id && s.id.toLowerCase().includes(term))
    );
  });

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end mb-8 px-6 pt-6">
        <div>
          <h1 className="text-[20px] font-bold tracking-tighter uppercase italic serif-italic">Supplier Entity Master</h1>
          <p className="text-[8px] font-bold opacity-40 uppercase tracking-widest mt-1">Directory of Registered Product Sources</p>
        </div>
        <div className="flex gap-2">
          <input 
            type="file" 
            ref={fileInputRef} 
            onChange={importFromExcel} 
            accept=".xlsx, .xls" 
            className="hidden" 
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-2 bg-blue-700 text-white px-4 py-3 border-2 border-blue-900 text-[11px] font-bold uppercase tracking-widest hover:bg-blue-600 transition-all cursor-pointer"
          >
            <Plus size={16} />
            Import Excel
          </button>
          <button 
            onClick={exportToExcel}
            className="flex items-center gap-2 bg-green-700 text-white px-4 py-3 border-2 border-green-800 text-[11px] font-bold uppercase tracking-widest hover:bg-green-600 transition-all cursor-pointer"
          >
            <FileSpreadsheet size={16} />
            Excel
          </button>
          <button 
            onClick={exportToPDF}
            className="flex items-center gap-2 bg-red-800 text-white px-4 py-3 border-2 border-red-900 text-[11px] font-bold uppercase tracking-widest hover:bg-red-700 transition-all cursor-pointer"
          >
            <FileText size={16} />
            PDF
          </button>
          <button 
            onClick={() => openModal()}
            className="flex items-center gap-2 bg-high-ink text-high-bg px-5 py-3 border-2 border-high-ink text-[11px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer"
          >
            <Truck size={16} />
            Register New Entry [+]
          </button>
        </div>
      </div>

      <div className="bg-high-bg border-t-2 border-high-ink flex-1 flex flex-col overflow-hidden">
        <div className="p-4 border-b border-high-ink/10 flex justify-between items-center bg-high-pane">
          <div className="flex items-center gap-4 flex-1">
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-high-ink opacity-20" size={16} />
              <input 
                type="text" 
                placeholder="QUERY DATAMART BY NAME, PHONE, UID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full bg-transparent border-none pl-10 pr-4 py-2 text-[11px] font-bold uppercase tracking-widest focus:ring-0 placeholder:text-high-ink/20"
              />
            </div>
          </div>
          <div className="text-[10px] font-black opacity-30 mono uppercase tracking-tight">
            Loaded_Records: {filteredSuppliers.length}
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-high-pane">
              <tr className="border-b border-high-ink/20">
                <th className="px-6 py-2.5 text-[10px] font-bold uppercase tracking-widest opacity-60">S.No</th>
                <th className="px-6 py-2.5 text-[10px] font-bold uppercase tracking-widest opacity-60">Lead Descriptor (Name/ID/TIN)</th>
                <th className="px-6 py-2.5 text-[10px] font-bold uppercase tracking-widest opacity-60">Location & Protocol</th>
                <th className="px-6 py-2.5 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Accounting State</th>
                <th className="px-6 py-2.5 text-[10px] font-bold uppercase tracking-widest opacity-60 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-high-line">
              {filteredSuppliers.map((supplier, index) => (
                <tr key={supplier.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4 mono text-xs font-bold opacity-40">
                    {index + 1}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold uppercase tracking-tighter">{supplier.name}</span>
                      <div className="flex gap-2 items-center mt-1">
                        <span className="text-[10px] mono opacity-40">UID: {supplier.id.substring(0, 8).toUpperCase()}</span>
                        {supplier.tinNumber && (
                          <span className="text-[10px] mono font-bold text-blue-700">| TIN: {supplier.tinNumber}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col max-w-xs">
                      <span className="text-[10px] font-bold uppercase opacity-60 truncate">{supplier.address || 'NO_ADDRESS_SET'}</span>
                      <div className="flex flex-col mt-1">
                        <span className="mono text-[11px] font-bold">{supplier.phone}</span>
                        <span className="text-[10px] opacity-60 font-bold lowercase tracking-tight">{supplier.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex flex-col items-end">
                      <span className={cn(
                        "text-sm font-black mono tracking-tighter",
                        supplier.currentBalance > 0 ? "text-red-600" : "text-green-600"
                      )}>
                        {formatCurrency(supplier.currentBalance)}
                      </span>
                      <span className="text-[9px] font-bold text-slate-400 uppercase">Current Payables</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-1">
                      {deleteConfirmId === supplier.id ? (
                        <div className="flex items-center gap-1 bg-red-50 p-1 border border-red-200">
                          <span className="text-[9px] font-black uppercase text-red-600 px-2 italic">Confirm?</span>
                          <button 
                            onClick={() => handleDelete(supplier.id)}
                            className="bg-red-700 text-white px-2 py-1 hover:bg-red-800 transition-all cursor-pointer text-[10px] font-bold uppercase"
                          >
                            Yes
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(null)}
                            className="bg-slate-200 text-slate-800 px-2 py-1 hover:bg-slate-300 transition-all cursor-pointer text-[10px] font-bold uppercase"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <>
                          <button 
                            onClick={() => openModal(supplier)}
                            className="bg-high-ink text-high-bg p-1.5 hover:invert transition-all cursor-pointer flex items-center gap-1 text-[10px] font-bold uppercase"
                          >
                            <Edit2 size={10} />
                            Edit
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(supplier.id)}
                            className="bg-red-700 text-white p-1.5 hover:bg-red-600 transition-all cursor-pointer flex items-center gap-1 text-[10px] font-bold uppercase"
                          >
                            <Trash2 size={10} />
                            Del
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {filteredSuppliers.length === 0 && (
            <div className="p-20 text-center flex flex-col items-center justify-center grayscale opacity-20">
              <Truck size={48} className="mb-4" />
              <p className="text-xs font-black uppercase tracking-widest">No matching datasets found in protocol</p>
            </div>
          )}
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={closeModal} className="absolute inset-0 bg-[#141414]/40 backdrop-blur-sm" />
            <motion.div initial={{ scale: 0.95, opacity: 0, y: 20 }} animate={{ scale: 1, opacity: 1, y: 0 }} exit={{ scale: 0.95, opacity: 0, y: 20 }} className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl overflow-hidden border border-[#141414]/10">
              <div className="bg-high-ink p-6 flex justify-between items-center text-high-bg">
                <Truck size={24} />
                <h2 className="text-lg font-bold uppercase italic serif-italic">Supplier Profile Editor</h2>
                <button onClick={closeModal} className="cursor-pointer"><X size={24} /></button>
              </div>
              <form onSubmit={handleSubmit} className="p-8 space-y-6">
                <div className="space-y-4">
                   <div>
                    <label className="text-[10px] font-bold text-high-ink opacity-40 uppercase mb-1 block">Legal Entity Name</label>
                    <input 
                      autoFocus
                      ref={nameInputRef}
                      required 
                      type="text"  
                      value={formData.name} 
                      onChange={(e) => setFormData({...formData, name: e.target.value})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          phoneInputRef.current?.focus();
                        }
                      }}
                      className="w-full px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm font-bold focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all uppercase" 
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <input 
                      ref={phoneInputRef}
                      type="text" 
                      placeholder="Phone" 
                      value={formData.phone} 
                      onChange={(e) => setFormData({...formData, phone: e.target.value})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          emailInputRef.current?.focus();
                        }
                      }}
                      className="px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all font-bold" 
                    />
                    <input 
                      ref={emailInputRef}
                      type="email" 
                      placeholder="Email" 
                      value={formData.email} 
                      onChange={(e) => setFormData({...formData, email: e.target.value})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          addressInputRef.current?.focus();
                        }
                      }}
                      className="px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all lowercase italic" 
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-high-ink opacity-40 uppercase mb-1 block">Physical Address</label>
                    <textarea 
                      ref={addressInputRef}
                      value={formData.address} 
                      onChange={(e) => setFormData({...formData, address: e.target.value})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          tinNumberInputRef.current?.focus();
                        }
                      }}
                      className="w-full px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm h-20 resize-none uppercase focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all" 
                      placeholder="ENTRANCE_STREET_CITY" 
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-high-ink opacity-40 uppercase mb-1 block">VAT TIN Number</label>
                    <input 
                      ref={tinNumberInputRef}
                      type="text" 
                      value={formData.tinNumber} 
                      onChange={(e) => setFormData({...formData, tinNumber: e.target.value})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          currentBalanceInputRef.current?.focus();
                        }
                      }}
                      className="w-full px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm font-bold uppercase focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all" 
                      placeholder="VAT_TIN_REG_NUMBER" 
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-high-ink opacity-40 uppercase mb-1 block">Opening Balance</label>
                    <input 
                      ref={currentBalanceInputRef}
                      type="number" 
                      value={formData.currentBalance} 
                      onChange={(e) => setFormData({...formData, currentBalance: Number(e.target.value)})} 
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          handleSubmit(e);
                        }
                      }}
                      className="w-full px-4 py-3 bg-high-ink/5 border border-high-ink/10 text-sm font-bold focus:outline-none focus:bg-white focus:ring-1 focus:ring-high-ink/20 transition-all" 
                    />
                  </div>
                </div>
                <div className="flex gap-4 pt-4 border-t border-high-ink/10">
                  <button type="button" onClick={closeModal} className="flex-1 py-4 text-[11px] font-bold uppercase bg-high-ink/5 hover:bg-high-ink/10 transition-colors cursor-pointer tracking-widest">Discard</button>
                  <button type="submit" className="flex-1 py-4 text-[11px] font-bold uppercase bg-high-ink text-high-bg hover:invert transition-all cursor-pointer tracking-widest border-2 border-high-ink">Update Records</button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {excelConflicts.length > 0 && currentConflictIdx >= 0 && currentConflictIdx < excelConflicts.length && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setExcelConflicts([]);
                setCurrentConflictIdx(-1);
              }}
              className="absolute inset-0 bg-high-ink/40 backdrop-blur-[2px]"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-xl bg-high-sidebar border-2 border-high-ink shadow-[20px_20px_0_0_rgba(20,20,20,0.1)] overflow-hidden z-10"
            >
              <div className="bg-high-ink p-4 flex justify-between items-center text-high-bg">
                <div>
                  <h2 className="text-xl font-bold uppercase italic serif-italic">Duplicate Resolution Workshop</h2>
                  <p className="mono text-[9px] opacity-40 uppercase tracking-widest mt-1">
                    Conflict {currentConflictIdx + 1} of {excelConflicts.length}
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setExcelConflicts([]);
                    setCurrentConflictIdx(-1);
                  }} 
                  className="hover:rotate-90 transition-transform cursor-pointer text-high-bg"
                >
                  <X size={24} strokeWidth={3} />
                </button>
              </div>

              <div className="p-8 space-y-6">
                <div>
                  <h3 className="text-sm font-bold uppercase tracking-wider mb-2">A conflict was detected for candidate:</h3>
                  <div className="p-3 bg-red-50 border border-red-200 rounded text-red-700 text-xs font-bold uppercase">
                    Detected duplicate on Name or Email ID: "{excelConflicts[currentConflictIdx].newSupplierData.name}"
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Existing Record */}
                  <div className="p-4 border border-high-ink/20 bg-high-bg/50 space-y-3">
                    <span className="text-[10px] font-bold opacity-40 uppercase tracking-wider block">CURRENT SYSTEM DATABASE</span>
                    <div className="space-y-2 text-xs font-mono">
                      <div><strong className="block text-[9px] opacity-50">NAME:</strong> {excelConflicts[currentConflictIdx].existingSupplier.name}</div>
                      <div><strong className="block text-[9px] opacity-50">PHONE:</strong> {excelConflicts[currentConflictIdx].existingSupplier.phone || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">EMAIL:</strong> {excelConflicts[currentConflictIdx].existingSupplier.email || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">ADDRESS:</strong> {excelConflicts[currentConflictIdx].existingSupplier.address || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">TIN NO:</strong> {excelConflicts[currentConflictIdx].existingSupplier.tinNumber || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">BALANCE:</strong> {formatCurrency(excelConflicts[currentConflictIdx].existingSupplier.currentBalance)}</div>
                    </div>
                  </div>

                  {/* New Record */}
                  <div className="p-4 border border-emerald-600/30 bg-emerald-50/20 space-y-3">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">EXCEL CANDIDATE RECORD</span>
                    <div className="space-y-2 text-xs font-mono">
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">NAME:</strong> {excelConflicts[currentConflictIdx].newSupplierData.name}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">PHONE:</strong> {excelConflicts[currentConflictIdx].newSupplierData.phone || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">EMAIL:</strong> {excelConflicts[currentConflictIdx].newSupplierData.email || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">ADDRESS:</strong> {excelConflicts[currentConflictIdx].newSupplierData.address || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">TIN NO:</strong> {excelConflicts[currentConflictIdx].newSupplierData.tinNumber || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">BALANCE:</strong> {formatCurrency(excelConflicts[currentConflictIdx].newSupplierData.currentBalance)}</div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4 border-t border-high-ink/10">
                  <button
                    type="button"
                    onClick={() => resolveCurrentConflict('skip')}
                    className="flex-1 px-4 py-3 border-2 border-high-ink hover:bg-high-ink hover:text-high-bg text-[10px] font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Skip &amp; Keep Current
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveCurrentConflict('replace')}
                    className="flex-1 px-4 py-3 bg-emerald-700 text-white hover:bg-emerald-600 text-[10px] font-bold uppercase tracking-wider cursor-pointer font-black"
                  >
                    Replace with Excel Data
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
