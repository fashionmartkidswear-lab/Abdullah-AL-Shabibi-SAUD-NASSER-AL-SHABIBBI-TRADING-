import React, { useState, useEffect } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, UserPlus, Phone, Mail, MapPin, FileSpreadsheet, FileText } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  tinNumber: string;
  creditLimit: number;
  currentBalance: number;
}

export function Customers() {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState<Customer | null>(null);
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    tinNumber: '',
    creditLimit: 0,
    currentBalance: 0
  });

  // Excel import conflict resolution states
  interface CustomerConflict {
    existingCustomer: Customer;
    newCustomerData: {
      name: string;
      email: string;
      phone: string;
      address: string;
      tinNumber: string;
      creditLimit: number;
      currentBalance: number;
      createdAt: string;
    };
  }
  const [excelConflicts, setExcelConflicts] = useState<CustomerConflict[]>([]);
  const [currentConflictIdx, setCurrentConflictIdx] = useState<number>(-1);
  const [importResults, setImportResults] = useState<{ imported: number; updated: number; skipped: number }>({ imported: 0, updated: 0, skipped: 0 });

  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const nameInputRef = React.useRef<HTMLInputElement>(null);
  const phoneInputRef = React.useRef<HTMLInputElement>(null);
  const emailInputRef = React.useRef<HTMLInputElement>(null);
  const addressInputRef = React.useRef<HTMLTextAreaElement>(null);
  const tinNumberInputRef = React.useRef<HTMLInputElement>(null);
  const creditLimitInputRef = React.useRef<HTMLInputElement>(null);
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
    const q = query(collection(db, 'customers'), orderBy('name'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Customer));
      setCustomers(data);
    }, (error) => {
      handleFirestoreError(error, OperationType.LIST, 'customers');
    });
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
        const conflictsList: CustomerConflict[] = [];

        for (const row of data) {
          // Map based on the user's provided Excel headers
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

          // Search duplicate in existing state
          const existingCustomer = customers.find(c => 
            c.name.toLowerCase() === name.toLowerCase() || 
            (email && c.email && c.email.toLowerCase() === email.toLowerCase())
          );

          const newCustomerData = {
            name,
            email: email || '',
            phone: phone || '',
            address: address || '',
            tinNumber: tinNumber || '',
            creditLimit: 0,
            currentBalance: balance,
            createdAt: new Date().toISOString()
          };

          if (existingCustomer) {
            conflictsList.push({
              existingCustomer,
              newCustomerData
            });
          } else {
            await addDoc(collection(db, 'customers'), newCustomerData);
            importedCount++;
          }
        }

        if (conflictsList.length > 0) {
          setExcelConflicts(conflictsList);
          setCurrentConflictIdx(0);
          setImportResults({ imported: importedCount, updated: 0, skipped: skippedCount });
        } else {
          alert(`Process Complete: ${importedCount} customers imported, ${skippedCount} skipped (invalid data).`);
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
        await updateDoc(doc(db, 'customers', currentConflict.existingCustomer.id), {
          name: currentConflict.newCustomerData.name,
          email: currentConflict.newCustomerData.email,
          phone: currentConflict.newCustomerData.phone,
          address: currentConflict.newCustomerData.address,
          tinNumber: currentConflict.newCustomerData.tinNumber,
          currentBalance: currentConflict.newCustomerData.currentBalance,
        });
        updatedCountVal++;
      } catch (err) {
        console.error("Failed to replace customer: ", err);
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

  const handleSubmit = async (e?: React.FormEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    try {
      // Manual creation check for unique name/email
      if (!editingCustomer) {
        const isDuplicate = customers.some(c => 
          c.name.toLowerCase() === formData.name.toLowerCase() ||
          (formData.email && c.email.toLowerCase() === formData.email.toLowerCase())
        );
        if (isDuplicate) {
          alert('Error: A customer with this name or email already exists.');
          return;
        }
      }

      if (editingCustomer) {
        await updateDoc(doc(db, 'customers', editingCustomer.id), formData);
      } else {
        await addDoc(collection(db, 'customers'), {
          ...formData,
          createdAt: new Date().toISOString()
        });
      }
      closeModal();
    } catch (error) {
      handleFirestoreError(error, editingCustomer ? OperationType.UPDATE : OperationType.CREATE, 'customers');
    }
  };

  const openModal = (customer?: Customer) => {
    if (customer) {
      setEditingCustomer(customer);
      setFormData({
        name: customer.name || '',
        phone: customer.phone || '',
        email: customer.email || '',
        address: customer.address || '',
        tinNumber: customer.tinNumber || '',
        creditLimit: customer.creditLimit || 0,
        currentBalance: customer.currentBalance || 0
      });
    } else {
      setEditingCustomer(null);
      setFormData({ name: '', phone: '', email: '', address: '', tinNumber: '', creditLimit: 0, currentBalance: 0 });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingCustomer(null);
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteDoc(doc(db, 'customers', id));
      setDeleteConfirmId(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `customers/${id}`);
    }
  };

  const filteredCustomers = customers.filter(c => 
    c.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.phone.includes(searchTerm) ||
    c.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
    c.id.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const exportToExcel = () => {
    const wsData = [
      ["CUSTOMER ENTITY MASTER REPORT"],
      [`Generated on: ${new Date().toLocaleString()}`],
      [],
      ['S.No', 'Name', 'VAT TIN No', 'Address', 'Gmail ID', 'Customer ID', 'Phone', 'Balance']
    ];

    filteredCustomers.forEach((c, index) => {
      wsData.push([
        index + 1,
        c.name,
        c.tinNumber || '---',
        c.address || '---',
        c.email || '---',
        c.id,
        c.phone || '---',
        c.currentBalance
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
    XLSX.utils.book_append_sheet(wb, ws, "Customers");
    XLSX.writeFile(wb, "Customer_Master_Report.xlsx");
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    
    // Header
    doc.setFontSize(18);
    doc.text("CUSTOMER ENTITY MASTER REPORT", 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);
    
    const tableData = filteredCustomers.map((c, index) => [
      index + 1,
      c.name,
      c.tinNumber || '---',
      c.address || '---',
      c.email || '---',
      c.id.substring(0, 8).toUpperCase()
    ]);

    autoTable(doc, {
      startY: 35,
      head: [['S.No', 'Name', 'VAT TIN No', 'Address', 'Gmail ID', 'Cust ID']],
      body: tableData,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [30, 41, 59] }
    });

    doc.save("Customer_Master_Report.pdf");
  };

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-end mb-8 px-6 pt-6">
        <div>
          <h1 className="text-[20px] font-bold tracking-tighter uppercase italic serif-italic">Customer Entity Master</h1>
          <p className="text-[8px] font-bold opacity-40 uppercase tracking-widest mt-1">Directory of Registered Node Partners</p>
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
            <UserPlus size={16} />
            Register New Entry [+]
          </button>
        </div>
      </div>

      <div className="bg-high-bg border-t-2 border-high-ink flex-1 flex flex-col overflow-hidden">
        <div className="h-12 border-b border-high-line flex items-center gap-0 bg-high-sidebar shrink-0">
          <div className="relative h-full flex-1">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 opacity-30" size={14} />
            <input 
              type="text" 
              placeholder="Query Datamart by Name, Phone, UID..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full h-full pl-10 pr-4 bg-transparent text-xs font-bold focus:outline-none focus:bg-white/50 transition-all uppercase tracking-tight"
            />
          </div>
          <div className="h-full border-l border-high-line flex items-center px-4 mono text-[10px] font-bold opacity-40 shrink-0">
            LOADED_RECORDS: {filteredCustomers.length}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto custom-scrollbar">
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
              {filteredCustomers.map((customer, index) => (
                <tr key={customer.id} className="hover:bg-black/5 transition-colors group">
                  <td className="px-6 py-4 mono text-xs font-bold opacity-40">
                    {index + 1}
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold uppercase tracking-tighter">{customer.name}</span>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] mono opacity-40">UID: {customer.id.substring(0, 8).toUpperCase()}</span>
                        {customer.tinNumber && (
                          <span className="text-[10px] mono font-bold text-blue-700">| TIN: {customer.tinNumber}</span>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex flex-col max-w-xs">
                      <span className="text-[10px] font-bold uppercase opacity-60 truncate">{customer.address || 'NO_ADDRESS_SET'}</span>
                      <div className="flex flex-col mt-1">
                        <span className="mono text-[11px] font-bold">{customer.phone}</span>
                        <span className="text-[10px] opacity-60 font-bold lowercase tracking-tight">{customer.email}</span>
                      </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex flex-col">
                      <span className={cn(
                        "mono text-sm font-bold",
                        customer.currentBalance > 0 ? "text-red-700 font-bold" : "text-green-700 font-bold"
                      )}>
                        {formatCurrency(customer.currentBalance)}
                      </span>
                      <span className="text-[9px] font-bold opacity-30">CREDIT_CAP: {formatCurrency(customer.creditLimit)}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 text-right">
                    <div className="flex justify-end gap-1">
                      {deleteConfirmId === customer.id ? (
                        <div className="flex items-center gap-1 bg-red-50 p-1 border border-red-200">
                          <span className="text-[9px] font-black uppercase text-red-600 px-2 italic">Confirm?</span>
                          <button 
                            onClick={() => handleDelete(customer.id)}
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
                            onClick={() => openModal(customer)}
                            className="bg-high-ink text-high-bg p-1.5 hover:invert transition-all cursor-pointer flex items-center gap-1 text-[10px] font-bold uppercase"
                          >
                            <Edit2 size={10} />
                            Edit
                          </button>
                          <button 
                            onClick={() => setDeleteConfirmId(customer.id)}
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
              {filteredCustomers.length === 0 && (
                <tr>
                  <td colSpan={4} className="px-6 py-12 text-center text-high-ink/20 mono text-[10px] uppercase tracking-widest">
                    Zero results returned for current query parameter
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
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="relative w-full max-w-lg bg-high-sidebar border-2 border-high-ink shadow-[20px_20px_0_0_rgba(20,20,20,0.1)]"
            >
              <div className="bg-high-ink p-4 flex justify-between items-center text-high-bg">
                <div className="flex items-center gap-3">
                  <div>
                    <h2 className="text-xl font-bold uppercase italic serif-italic">
                      {editingCustomer ? 'Modify Entry' : 'Manual Registration'}
                    </h2>
                    <p className="mono text-[9px] opacity-40 uppercase tracking-widest mt-1">Buffer: Customer_Data_Nexus</p>
                  </div>
                </div>
                <button onClick={closeModal} className="hover:rotate-90 transition-transform cursor-pointer">
                  <X size={24} strokeWidth={3} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-6">
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Legal Entity Identity</label>
                    <input 
                      autoFocus
                      ref={nameInputRef}
                      type="text" 
                      required
                      value={formData.name}
                      onChange={(e) => setFormData({...formData, name: e.target.value})}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          phoneInputRef.current?.focus();
                        }
                      }}
                      className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm font-bold uppercase tracking-tight focus:bg-white focus:outline-none transition-all"
                      placeholder="FULL_LEGAL_ENTITY_NAME"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Comm: Phone</label>
                      <input 
                        ref={phoneInputRef}
                        type="text" 
                        value={formData.phone}
                        onChange={(e) => setFormData({...formData, phone: e.target.value})}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            emailInputRef.current?.focus();
                          }
                        }}
                        className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none"
                        placeholder="+964_000_000"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Comm: Digital</label>
                      <input 
                        ref={emailInputRef}
                        type="email" 
                        value={formData.email}
                        onChange={(e) => setFormData({...formData, email: e.target.value})}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addressInputRef.current?.focus();
                          }
                        }}
                        className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm font-bold lowercase tracking-tight focus:bg-white focus:outline-none"
                        placeholder="ENTITY@NODE.DOMAIN"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Physical Node Location</label>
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
                      className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm font-bold focus:bg-white focus:outline-none h-20 resize-none uppercase"
                      placeholder="STREET_BUILDING_ZONE_CITY"
                    />
                  </div>

                  <div>
                    <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">VAT TIN Number</label>
                    <input 
                      ref={tinNumberInputRef}
                      type="text" 
                      value={formData.tinNumber}
                      onChange={(e) => setFormData({...formData, tinNumber: e.target.value})}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          creditLimitInputRef.current?.focus();
                        }
                      }}
                      className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm mono font-bold focus:bg-white focus:outline-none uppercase"
                      placeholder="VAT_TIN_REG_NUMBER"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4 pt-4 border-t border-high-ink/10">
                    <div>
                      <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Financial: Credit_Limit</label>
                      <input 
                        ref={creditLimitInputRef}
                        type="number" 
                        value={formData.creditLimit}
                        onChange={(e) => setFormData({...formData, creditLimit: Number(e.target.value)})}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            currentBalanceInputRef.current?.focus();
                          }
                        }}
                        className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm mono font-bold text-blue-700 font-bold focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold opacity-40 uppercase tracking-widest mb-1.5 block">Financial: Opening_Balance</label>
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
                        className="w-full px-4 py-3 bg-white/50 border border-high-ink text-sm mono font-bold text-red-700 font-bold focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button 
                    type="button"
                    onClick={closeModal}
                    className="flex-1 px-6 py-4 border-2 border-high-ink text-[11px] font-bold uppercase tracking-widest hover:bg-high-ink hover:text-high-bg transition-colors cursor-pointer"
                  >
                    Abort_Process [ ESC ]
                  </button>
                  <button 
                    type="submit"
                    className="flex-1 px-6 py-4 bg-high-ink text-high-bg border-2 border-high-ink text-[11px] font-bold uppercase tracking-widest hover:invert transition-all cursor-pointer"
                  >
                    Commit_To_Database [ ENTER ]
                  </button>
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
                    Detected duplicate on Name or Email ID: "{excelConflicts[currentConflictIdx].newCustomerData.name}"
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Existing Record */}
                  <div className="p-4 border border-high-ink/20 bg-high-bg/50 space-y-3">
                    <span className="text-[10px] font-bold opacity-40 uppercase tracking-wider block">CURRENT SYSTEM DATABASE</span>
                    <div className="space-y-2 text-xs font-mono">
                      <div><strong className="block text-[9px] opacity-50">NAME:</strong> {excelConflicts[currentConflictIdx].existingCustomer.name}</div>
                      <div><strong className="block text-[9px] opacity-50">PHONE:</strong> {excelConflicts[currentConflictIdx].existingCustomer.phone || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">EMAIL:</strong> {excelConflicts[currentConflictIdx].existingCustomer.email || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">ADDRESS:</strong> {excelConflicts[currentConflictIdx].existingCustomer.address || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">TIN NO:</strong> {excelConflicts[currentConflictIdx].existingCustomer.tinNumber || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50">BALANCE:</strong> {formatCurrency(excelConflicts[currentConflictIdx].existingCustomer.currentBalance)}</div>
                    </div>
                  </div>

                  {/* New Record */}
                  <div className="p-4 border border-emerald-600/30 bg-emerald-50/20 space-y-3">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">EXCEL CANDIDATE RECORD</span>
                    <div className="space-y-2 text-xs font-mono">
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">NAME:</strong> {excelConflicts[currentConflictIdx].newCustomerData.name}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">PHONE:</strong> {excelConflicts[currentConflictIdx].newCustomerData.phone || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">EMAIL:</strong> {excelConflicts[currentConflictIdx].newCustomerData.email || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">ADDRESS:</strong> {excelConflicts[currentConflictIdx].newCustomerData.address || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">TIN NO:</strong> {excelConflicts[currentConflictIdx].newCustomerData.tinNumber || '---'}</div>
                      <div><strong className="block text-[9px] opacity-50 text-emerald-600">BALANCE:</strong> {formatCurrency(excelConflicts[currentConflictIdx].newCustomerData.currentBalance)}</div>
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
