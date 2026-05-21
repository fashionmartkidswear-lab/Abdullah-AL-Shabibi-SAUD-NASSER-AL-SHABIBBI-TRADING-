import React, { useState, useEffect, useCallback, memo } from 'react';
import { collection, onSnapshot, addDoc, updateDoc, deleteDoc, doc, query, orderBy } from '../lib/firebase';
import { db } from '../lib/firebase';
import { Search, Plus, Edit2, Trash2, X, Package, Ruler, Tags, DollarSign, Barcode, AlertCircle, Wand2, RefreshCw, Truck, FileText, FileSpreadsheet, Bookmark } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { formatCurrency, cn, handleFirestoreError, OperationType } from '../lib/utils';
import { translateToArabic } from '../services/aiService';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

interface Item {
  id: string;
  name: string;
  nameAr?: string;
  code: string;
  barcode: string;
  category: string;
  unit: string;
  purchasePrice: number;
  salePrice: number;
  minStock: number;
  currentStock: number;
  vatRate: number;
  supplierId: string;
  supplierName: string;
  brand?: string;
  brandName?: string;
}

const ItemRow = memo(function ItemRow({
  item,
  isActive,
  index,
  onPrintBarcode,
  onEdit,
  onDelete,
  onMouseEnter
}: {
  item: Item;
  isActive: boolean;
  index: number;
  onPrintBarcode: (item: Item) => void;
  onEdit: (item: Item) => void;
  onDelete: (id: string) => void;
  onMouseEnter: () => void;
}) {
  const profit = item.salePrice - item.purchasePrice;
  const margin = item.salePrice > 0 ? (profit / item.salePrice) * 100 : 0;

  return (
    <tr 
      id={`inventory-row-${index}`}
      onMouseEnter={onMouseEnter}
      className={cn(
        "transition-all duration-150 group cursor-pointer border-l-4",
        isActive 
          ? "bg-[#141414]/5 border-l-[#141414] font-medium" 
          : "hover:bg-[#141414]/2 border-l-transparent"
      )}
    >
      <td className="px-6 py-4">
        <div className="flex flex-col">
          <span className="text-sm font-bold text-[#141414] uppercase">{item.name}</span>
          {item.nameAr && <span className="text-xs font-bold text-[#141414]/60 font-medium" dir="rtl">{item.nameAr}</span>}
          <div className="flex items-center gap-2 mt-0.5">
            <span className="text-[10px] text-blue-600 font-mono font-bold tracking-tighter">SKU: {item.code}</span>
            {item.barcode && <span className="text-[10px] text-[#141414]/30 font-mono italic">| BC: {item.barcode}</span>}
          </div>
        </div>
      </td>
      <td className="px-6 py-4">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-1.5">
            <Truck size={10} className="text-[#141414]/30" />
            <span className="text-[10px] font-bold uppercase text-[#141414]/60 truncate max-w-[120px]">
              {item.supplierName || 'Self-Sourced'}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Bookmark size={10} className="text-[#141414]/30" />
            <span className="text-[10px] font-bold uppercase text-[#141414]/60">{item.brandName || 'Unbranded'}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Tags size={10} className="text-[#141414]/30" />
            <span className="text-[10px] font-bold uppercase text-[#141414]/60">{item.category}</span>
          </div>
          <div className="flex items-center gap-1.5">
            <Ruler size={10} className="text-[#141414]/30" />
            <span className="text-[10px] font-bold uppercase text-[#141414]/60">{item.unit}</span>
          </div>
        </div>
      </td>
      <td className="px-6 py-4 border-l border-[#141414]/5">
        <div className="flex flex-col">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-mono font-bold text-[#141414]/40">P: {formatCurrency(item.purchasePrice)}</span>
            <span className="text-[10px] font-black text-green-600 bg-green-50 px-1 rounded italic">{margin.toFixed(0)}% MAR</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs font-mono font-bold text-blue-600">S: {formatCurrency(item.salePrice)}</span>
            <span className="text-[10px] font-bold text-[#141414]/30 italic">VAT: {item.vatRate || 5}%</span>
          </div>
        </div>
      </td>
      <td className="px-6 py-4">
        <div className="flex flex-col items-center">
          <span className={cn(
            "text-sm font-bold",
            item.currentStock <= item.minStock ? "text-red-600" : "text-[#141414]"
          )}>
            {item.currentStock}
          </span>
          {item.currentStock <= item.minStock && (
            <div className="flex items-center gap-1 mt-0.5 bg-red-100 text-red-700 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase animate-pulse">
              <AlertCircle size={8} /> REORDER
            </div>
          )}
        </div>
      </td>
      <td className="px-6 py-4">
        <div className="flex items-center justify-end gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
          <button 
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onPrintBarcode(item);
            }}
            className="p-2 text-emerald-600 hover:bg-emerald-50 rounded-lg cursor-pointer"
            title="Print Barcode Label"
          >
            <Barcode size={16} />
          </button>
          <button 
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onEdit(item);
            }} 
            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
          >
            <Edit2 size={16} />
          </button>
          <button 
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onDelete(item.id);
            }} 
            className="p-2 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
          >
            <Trash2 size={16} />
          </button>
        </div>
      </td>
    </tr>
  );
});

export function Items() {
  const [items, setItems] = useState<Item[]>([]);
  const [categories, setCategories] = useState<{id: string, name: string}[]>([]);
  const [brands, setBrands] = useState<{id: string, name: string}[]>([]);
  const [units, setUnits] = useState<{id: string, name: string}[]>([]);
  const [suppliers, setSuppliers] = useState<{id: string, name: string}[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<Item | null>(null);
  const [isTranslating, setIsTranslating] = useState(false);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Excel import conflict resolution states
  interface ItemConflict {
    existingItem: Item;
    newItemData: {
      name: string;
      nameAr: string;
      code: string;
      barcode: string;
      category: string;
      unit: string;
      purchasePrice: number;
      salePrice: number;
      minStock: number;
      currentStock: number;
      vatRate: number;
      brand: string;
      brandName: string;
      supplierId: string;
      supplierName: string;
      createdAt: string;
    };
  }
  const [excelConflicts, setExcelConflicts] = useState<ItemConflict[]>([]);
  const [currentConflictIdx, setCurrentConflictIdx] = useState<number>(-1);
  const [importResults, setImportResults] = useState<{ imported: number; updated: number; skipped: number }>({ imported: 0, updated: 0, skipped: 0 });
  
  // Custom input refs for Enter key navigation
  const codeRef = React.useRef<HTMLInputElement>(null);
  const nameArRef = React.useRef<HTMLInputElement>(null);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const barcodeRef = React.useRef<HTMLInputElement>(null);
  const unitRef = React.useRef<HTMLSelectElement>(null);
  const categoryRef = React.useRef<HTMLSelectElement>(null);
  const brandRef = React.useRef<HTMLSelectElement>(null);
  const supplierRef = React.useRef<HTMLSelectElement>(null);
  const purchasePriceRef = React.useRef<HTMLInputElement>(null);
  const salePriceRef = React.useRef<HTMLInputElement>(null);
  const vatRateRef = React.useRef<HTMLSelectElement>(null);
  const minStockRef = React.useRef<HTMLInputElement>(null);
  const currentStockRef = React.useRef<HTMLInputElement>(null);

  // Focus effect on modal open
  useEffect(() => {
    if (isModalOpen) {
      setTimeout(() => {
        codeRef.current?.focus();
        codeRef.current?.select();
      }, 50);
    }
  }, [isModalOpen]);

  // Tab State
  const [activeTab, setActiveTab] = useState<'catalog' | 'barcode-studio'>('catalog');

  // Key-driven table navigation state
  const [activeRowIndex, setActiveRowIndex] = useState<number>(-1);

  // Sync index to 0 when items loaded/filtered
  useEffect(() => {
    setActiveRowIndex(items.length > 0 ? 0 : -1);
  }, [items]);

  // Barcode Workshop Customization States
  const [selectedItem, setSelectedItem] = useState<Item | null>(null);
  const [barcodePreset, setBarcodePreset] = useState<'classic' | 'elegant' | 'retail' | 'compact'>('classic');
  const [labelWidth, setLabelWidth] = useState(300);
  const [labelHeight, setLabelHeight] = useState(160);
  const [fontSizeScale, setFontSizeScale] = useState(1.0);
  const [barcodeScale, setBarcodeScale] = useState(1.4);
  const [barcodeHeight, setBarcodeHeight] = useState(48);
  const [printCopies, setPrintCopies] = useState(12);
  const [companyHeader, setCompanyHeader] = useState('IQ TRADE COMPANY');

  const [showItemName, setShowItemName] = useState(true);
  const [showItemCode, setShowItemCode] = useState(true);
  const [showItemPrice, setShowItemPrice] = useState(true);
  const [showBrand, setShowBrand] = useState(true);
  const [showCategory, setShowCategory] = useState(false);

  // Auto-fill first item as selected target for barcode studio
  useEffect(() => {
    if (items.length > 0 && !selectedItem) {
      setSelectedItem(items[0]);
    }
  }, [items, selectedItem]);

  const handlePrintBarcodeShortcut = useCallback((item: Item) => {
    setSelectedItem(item);
    setActiveTab('barcode-studio');
  }, []);

  const scrollToRow = useCallback((index: number) => {
    const el = document.getElementById(`inventory-row-${index}`);
    if (el) {
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (activeTab !== 'catalog') return;
      if (isModalOpen || excelConflicts.length > 0) return;

      const currentItems = items;
      if (!currentItems || currentItems.length === 0) return;

      const isInputFocused = document.activeElement && (
        document.activeElement.tagName === 'INPUT' || 
        document.activeElement.tagName === 'SELECT' || 
        document.activeElement.tagName === 'TEXTAREA'
      );

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveRowIndex(prev => {
          const nextIdx = prev + 1 >= currentItems.length ? 0 : prev + 1;
          setTimeout(() => scrollToRow(nextIdx), 10);
          return nextIdx;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveRowIndex(prev => {
          const nextIdx = prev - 1 < 0 ? currentItems.length - 1 : prev - 1;
          setTimeout(() => scrollToRow(nextIdx), 10);
          return nextIdx;
        });
      } else if (e.key === 'Enter') {
        if (activeRowIndex >= 0 && activeRowIndex < currentItems.length) {
          e.preventDefault();
          openModal(currentItems[activeRowIndex]);
        }
      } else if (e.key.toLowerCase() === 'b' && !isInputFocused) {
        if (activeRowIndex >= 0 && activeRowIndex < currentItems.length) {
          e.preventDefault();
          handlePrintBarcodeShortcut(currentItems[activeRowIndex]);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, activeTab, isModalOpen, excelConflicts, activeRowIndex, handlePrintBarcodeShortcut, scrollToRow]);

  const [formData, setFormData] = useState({
    name: '',
    nameAr: '',
    code: '',
    barcode: '',
    category: 'General',
    unit: 'PCS',
    purchasePrice: 0,
    salePrice: 0,
    minStock: 0,
    currentStock: 0,
    vatRate: 5,
    supplierId: '',
    supplierName: '',
    brand: '',
    brandName: ''
  });

  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(25);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [isLoading, setIsLoading] = useState(false);

  const fetchItems = async () => {
    setIsLoading(true);
    try {
      const url = `/api/db/items?page=${currentPage}&limit=${itemsPerPage}&search=${encodeURIComponent(searchTerm)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load inventory items");
      const result = await res.json();
      
      if (result.pagination) {
        setItems(result.data);
        setTotalItems(result.pagination.total);
        setTotalPages(result.pagination.totalPages);
      } else {
        setItems(result);
        setTotalItems(result.length);
        setTotalPages(1);
      }
    } catch (error) {
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm]);

  useEffect(() => {
    const delayDebounceFn = setTimeout(() => {
      fetchItems();
    }, 250);

    return () => clearTimeout(delayDebounceFn);
  }, [currentPage, itemsPerPage, searchTerm]);

  useEffect(() => {
    const qC = query(collection(db, 'categories'), orderBy('name'));
    const unsubscribeC = onSnapshot(qC, (snapshot) => {
      setCategories(snapshot.docs.map(doc => ({ id: doc.id, name: doc.data().name })));
    });

    const qU = query(collection(db, 'units'), orderBy('name'));
    const unsubscribeU = onSnapshot(qU, (snapshot) => {
      setUnits(snapshot.docs.map(doc => ({ id: doc.id, name: doc.data().name })));
    });

    const qB = query(collection(db, 'brands'), orderBy('name'));
    const unsubscribeB = onSnapshot(qB, (snapshot) => {
      setBrands(snapshot.docs.map(doc => ({ id: doc.id, name: doc.data().name })));
    });

    const qS = query(collection(db, 'suppliers'), orderBy('name'));
    const unsubscribeS = onSnapshot(qS, (snapshot) => {
      setSuppliers(snapshot.docs.map(doc => ({ id: doc.id, name: doc.data().name })));
    });

    return () => {
      unsubscribeC();
      unsubscribeU();
      unsubscribeB();
      unsubscribeS();
    };
  }, []);

  const handleSubmit = async (e?: React.FormEvent | React.KeyboardEvent) => {
    if (e) e.preventDefault();
    try {
      // Check for unique barcode
      if (formData.barcode) {
        const isDuplicate = items.some(item => 
          item.barcode === formData.barcode && 
          (!editingItem || item.id !== editingItem.id)
        );
        if (isDuplicate) {
          alert('Error: This barcode is already assigned to another item.');
          return;
        }
      }

      if (editingItem) {
        await updateDoc(doc(db, 'items', editingItem.id), formData);
      } else {
        await addDoc(collection(db, 'items'), {
          ...formData,
          createdAt: new Date().toISOString()
        });
      }
      closeModal();
      fetchItems();
    } catch (error) {
      handleFirestoreError(error, editingItem ? OperationType.UPDATE : OperationType.CREATE, 'items');
    }
  };

  const openModal = (item?: Item) => {
    if (item) {
      setEditingItem(item);
      setFormData({ 
        name: item.name,
        nameAr: item.nameAr || '',
        code: item.code,
        barcode: item.barcode,
        category: item.category,
        unit: item.unit,
        purchasePrice: item.purchasePrice,
        salePrice: item.salePrice,
        minStock: item.minStock,
        currentStock: item.currentStock,
        vatRate: item.vatRate || 5,
        supplierId: item.supplierId || '',
        supplierName: item.supplierName || '',
        brand: item.brand || '',
        brandName: item.brandName || ''
      });
    } else {
      setEditingItem(null);
      setFormData({
        name: '',
        nameAr: '',
        code: `ITM-${Date.now().toString().slice(-6)}`,
        barcode: '',
        category: 'General',
        unit: 'PCS',
        purchasePrice: 0,
        salePrice: 0,
        minStock: 5,
        currentStock: 0,
        vatRate: 5,
        supplierId: '',
        supplierName: '',
        brand: '',
        brandName: ''
      });
    }
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingItem(null);
  };

  const handleDelete = (id: string) => {
    setDeleteConfirmId(id);
  };

  const handleAutoTranslate = async () => {
    if (!formData.name) return;
    setIsTranslating(true);
    try {
      const translated = await translateToArabic(formData.name);
      setFormData(prev => ({ ...prev, nameAr: translated }));
    } catch (error: any) {
      console.error(error);
      alert(error.message || "Failed to translate English name to Arabic. Please verify that GEMINI_API_KEY is configured in your Settings > Secrets.");
    } finally {
      setIsTranslating(false);
    }
  };

  const generateBarcode = () => {
    const random = Math.floor(100000000000 + Math.random() * 900000000000).toString();
    setFormData(prev => ({ ...prev, barcode: random }));
  };

  const renderCode39 = (codeVal: string, barWidth: number = 1.4, barHeight: number = 48) => {
    const alphabet: Record<string, string> = {
      '0': '101001101101', '1': '110100101011', '2': '101100101011', '3': '110110010101',
      '4': '101001101011', '5': '110100110101', '6': '101100110101', '7': '101001011011',
      '8': '110100101101', '9': '101100101101', 'A': '110101001011', 'B': '101101001011',
      'C': '110110100101', 'D': '101011001011', 'E': '110101100101', 'F': '101101100101',
      'G': '101010011011', 'H': '110101001101', 'I': '101101001101', 'J': '101011001101',
      'K': '110101010011', 'L': '101101010011', 'M': '110110101001', 'N': '101011010011',
      'O': '110101101001', 'P': '101101101001', 'Q': '101010110011', 'R': '110101011001',
      'S': '101101011001', 'T': '101011011001', 'U': '110010101011', 'V': '100110101011',
      'W': '110011010101', 'X': '100101101011', 'Y': '110010110101', 'Z': '100111010101',
      '-': '100101011011', '.': '110010101101', ' ': '100110101101', '*': '100101101101',
      '$': '100100100101', '/': '100100101001', '+': '100101001001', '%': '101001001001'
    };

    const cleanVal = (codeVal || '9999').toUpperCase().replace(/[^A-Z0-9\-.\s\$/+%*]/g, '');
    const code = '*' + (cleanVal.length === 0 ? 'ITEM' : cleanVal) + '*';
    let binaryString = '';
    
    for (let i = 0; i < code.length; i++) {
      const char = code[i];
      const pattern = alphabet[char] || alphabet[' '];
      binaryString += pattern + '0';
    }

    const svgWidth = binaryString.length * barWidth;
    
    const rects = [];
    for (let i = 0; i < binaryString.length; i++) {
      if (binaryString[i] === '1') {
        rects.push(
          <rect 
            key={i} 
            x={i * barWidth} 
            y={0} 
            width={barWidth + 0.1} 
            height={barHeight} 
            fill="currentColor"
          />
        );
      }
    }

    return {
      svgWidth,
      elements: rects
    };
  };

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
        const conflictsList: ItemConflict[] = [];

        for (const row of data) {
          const name = row['Name'] || row['name'];
          const nameAr = row['Name Arabic'] || row['name arabic'] || row['name_ar'];
          const code = row['SKU Code'] || row['sku code'] || row['code'] || `ITM-${Date.now().toString().slice(-6)}`;
          const barcode = String(row['Barcode'] || row['barcode'] || '');
          const category = row['Category'] || row['category'] || 'General';
          const unit = row['Unit'] || row['unit'] || 'PCS';
          const brandName = row['Brand'] || row['brand'] || '';
          const purchasePrice = Number(row['Purchase Price'] || row['purchase price'] || row['purchase_price'] || 0);
          const salePrice = Number(row['Sale Price'] || row['sale price'] || row['sale_price'] || 0);
          const minStock = Number(row['Min Stock'] || row['min stock'] || row['min_stock'] || 5);
          const currentStock = Number(row['Current Stock'] || row['current stock'] || row['current_stock'] || 0);
          const vatRate = Number(row['VAT Rate'] || row['vat rate'] || row['vat_rate'] || 5);
          const supplierName = row['Supplier'] || row['supplier'] || '';

          if (!name) {
            skippedCount++;
            continue;
          }

          const existingItem = items.find(item => 
            (barcode && item.barcode === barcode) || 
            (item.code === code) ||
            (item.name.toLowerCase() === name.toLowerCase())
          );

          const supplier = suppliers.find(s => s.name.toLowerCase() === supplierName.toLowerCase());
          const brand = brands.find(b => b.name.toLowerCase() === brandName.toLowerCase());

          const newItemData = {
            name,
            nameAr: nameAr || '',
            code,
            barcode: barcode || '',
            category,
            unit,
            purchasePrice,
            salePrice,
            minStock,
            currentStock,
            vatRate,
            brand: brand ? brand.id : '',
            brandName: brand ? brand.name : brandName,
            supplierId: supplier ? supplier.id : '',
            supplierName: supplier ? supplier.name : supplierName,
            createdAt: new Date().toISOString()
          };

          if (existingItem) {
            conflictsList.push({
              existingItem,
              newItemData
            });
          } else {
            await addDoc(collection(db, 'items'), newItemData);
            importedCount++;
          }
        }

        if (conflictsList.length > 0) {
          setExcelConflicts(conflictsList);
          setCurrentConflictIdx(0);
          setImportResults({ imported: importedCount, updated: 0, skipped: skippedCount });
        } else {
          alert(`Process Complete: ${importedCount} items imported, ${skippedCount} skipped (invalid data).`);
          fetchItems();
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
        await updateDoc(doc(db, 'items', currentConflict.existingItem.id), {
          name: currentConflict.newItemData.name,
          nameAr: currentConflict.newItemData.nameAr,
          code: currentConflict.newItemData.code,
          barcode: currentConflict.newItemData.barcode,
          category: currentConflict.newItemData.category,
          unit: currentConflict.newItemData.unit,
          purchasePrice: currentConflict.newItemData.purchasePrice,
          salePrice: currentConflict.newItemData.salePrice,
          minStock: currentConflict.newItemData.minStock,
          currentStock: currentConflict.newItemData.currentStock,
          vatRate: currentConflict.newItemData.vatRate,
          brand: currentConflict.newItemData.brand,
          brandName: currentConflict.newItemData.brandName,
          supplierId: currentConflict.newItemData.supplierId,
          supplierName: currentConflict.newItemData.supplierName,
        });
        updatedCountVal++;
      } catch (err) {
        console.error("Failed to replace item: ", err);
      }
    } else {
      skippedCountVal++;
    }

    const nextIdx = currentConflictIdx + 1;
    if (nextIdx < excelConflicts.length) {
      setCurrentConflictIdx(nextIdx);
      setImportResults({ ...importResults, updated: updatedCountVal, skipped: skippedCountVal });
    } else {
      alert(`Process Complete: Imported ${importResults.imported} brand-new items, Replaced ${updatedCountVal} duplicate items, and Skipped ${skippedCountVal} items.`);
      setExcelConflicts([]);
      setCurrentConflictIdx(-1);
      fetchItems();
    }
  };

  const exportToExcel = () => {
    const wsData = [
      ["INVENTORY MASTER REPORT"],
      [`Generated on: ${new Date().toLocaleString()}`],
      [],
      ['S.No', 'Name', 'Name Arabic', 'SKU Code', 'Barcode', 'Category', 'Brand', 'Unit', 'Purchase Price', 'Sale Price', 'VAT Rate', 'Current Stock', 'Min Stock', 'Supplier']
    ];

    filteredItems.forEach((item, index) => {
      wsData.push([
        index + 1,
        item.name,
        item.nameAr || '',
        item.code,
        item.barcode || '',
        item.category,
        item.brandName || '',
        item.unit,
        item.purchasePrice,
        item.salePrice,
        item.vatRate,
        item.currentStock,
        item.minStock,
        item.supplierName || 'Self-Sourced'
      ]);
    });

    const ws = XLSX.utils.aoa_to_sheet(wsData);
    
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: 12 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: 12 } }
    ];

    ws['!cols'] = [
      { wch: 5 }, { wch: 30 }, { wch: 30 }, { wch: 15 }, { wch: 20 },
      { wch: 15 }, { wch: 10 }, { wch: 15 }, { wch: 15 }, { wch: 10 },
      { wch: 15 }, { wch: 15 }, { wch: 30 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Inventory_Master");
    XLSX.writeFile(wb, "Inventory_Master_Report.xlsx");
  };

  const exportToPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(18);
    doc.text("INVENTORY MASTER REPORT", 14, 20);
    doc.setFontSize(10);
    doc.text(`Generated on: ${new Date().toLocaleString()}`, 14, 28);
    
    const tableData = filteredItems.map((item, index) => [
      index + 1,
      item.name,
      item.code,
      item.barcode || '---',
      item.category,
      item.currentStock,
      formatCurrency(item.salePrice)
    ]);

    autoTable(doc, {
      startY: 35,
      head: [['S.No', 'Item Name', 'SKU', 'Barcode', 'Category', 'Stock', 'Price']],
      body: tableData,
      theme: 'grid',
      styles: { fontSize: 8 },
      headStyles: { fillColor: [20, 20, 20] }
    });

    doc.save("Inventory_Master_Report.pdf");
  };

  const filteredItems = items;

  return (
    <div className="space-y-6">
      {/* Inject custom printable CSS styles for barcode labeling hardware */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #barcode-print-sheet, #barcode-print-sheet * {
            visibility: visible !important;
          }
          #barcode-print-sheet {
            display: flex !important;
            flex-wrap: wrap !important;
            align-content: flex-start !important;
            gap: 12px !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            height: auto !important;
            background: white !important;
            margin: 0 !important;
            padding: 8px !important;
          }
        }
      `}</style>

      <div className="flex justify-between items-end">
        <div>
          <h1 className="text-3xl font-bold text-[#141414] tracking-tighter uppercase italic">Inventory Master</h1>
          <p className="text-sm font-medium text-[#141414]/50 italic">SKU REPOSITORY AND ASSET CATALOG</p>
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
            className="flex items-center gap-2 bg-blue-700 text-white px-4 py-3 rounded-xl text-[11px] font-bold uppercase tracking-widest hover:bg-blue-600 transition-all cursor-pointer shadow-lg shadow-blue-900/10"
          >
            <Plus size={16} />
            Import Excel
          </button>
          <button 
            onClick={exportToExcel}
            className="flex items-center gap-2 bg-green-700 text-white px-4 py-3 rounded-xl text-[11px] font-bold uppercase tracking-widest hover:bg-green-600 transition-all cursor-pointer shadow-lg shadow-green-900/10"
          >
            <FileSpreadsheet size={16} />
            Excel
          </button>
          <button 
            onClick={exportToPDF}
            className="flex items-center gap-2 bg-red-800 text-white px-4 py-3 rounded-xl text-[11px] font-bold uppercase tracking-widest hover:bg-red-700 transition-all cursor-pointer shadow-lg shadow-red-900/10"
          >
            <FileText size={16} />
            PDF
          </button>
          <button 
            onClick={() => openModal()}
            className="flex items-center gap-2 bg-[#141414] text-white px-6 py-3 rounded-xl text-xs font-bold hover:scale-105 transition-all shadow-lg shadow-black/10 cursor-pointer uppercase"
          >
            <Package size={16} />
            Index New Asset [+]
          </button>
        </div>
      </div>

      {/* Premium Segmented Interface Switcher */}
      <div className="flex border-b border-[#141414]/10 pb-px">
        <button 
          onClick={() => setActiveTab('catalog')} 
          className={cn(
            "px-6 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2",
            activeTab === 'catalog' ? "border-[#141414] text-[#141414] font-black" : "border-transparent text-[#141414]/40 hover:text-[#141414]/70"
          )}
        >
          <Package size={14} />
          Asset Catalog
        </button>
        <button 
          onClick={() => setActiveTab('barcode-studio')} 
          className={cn(
            "px-6 py-3 text-xs font-bold uppercase tracking-wider border-b-2 transition-all cursor-pointer flex items-center gap-2",
            activeTab === 'barcode-studio' ? "border-[#141414] text-[#141414] font-black" : "border-transparent text-[#141414]/40 hover:text-[#141414]/70"
          )}
        >
          <Barcode size={14} />
          Barcode Print Studio
        </button>
      </div>

      {activeTab === 'catalog' && (
        <div className="bg-white rounded-2xl border border-[#141414]/5 shadow-sm overflow-hidden flex flex-col max-h-[calc(100vh-200px)]">
        <div className="p-4 border-b border-[#141414]/5 flex items-center justify-between gap-4 bg-[#141414]/2 shrink-0">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-[#141414]/30" size={16} />
            <input 
              type="text" 
              placeholder="Search by SKU Code, Name or Barcode..." 
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-[#141414]/10 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#141414]/5"
            />
          </div>
          <div className="flex gap-2 shrink-0">
             <div className="flex items-center gap-2 px-3 py-1 bg-white rounded border border-[#141414]/5 text-[10px] font-bold text-[#141414]/60">
              <div className="w-1.5 h-1.5 rounded-full bg-red-500" />
              LOW STOCK: {items.filter(i => i.currentStock <= i.minStock).length}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto overflow-y-auto flex-grow relative scroll-smooth min-h-0">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-zinc-100 border-b border-[#141414]/10 shadow-[0_1px_0_0_rgba(20,20,20,0.05)]">
              <tr>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/60">Item Analysis</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/60">Supplier / Class</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/60 border-l border-[#141414]/10">Valuation & Profit</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/60 text-center">In-Stock</th>
                <th className="px-6 py-4 text-[10px] font-bold uppercase text-[#141414]/60 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#141414]/5">
              {filteredItems.map((item, idx) => (
                <ItemRow 
                  key={item.id}
                  item={item}
                  isActive={idx === activeRowIndex}
                  index={idx}
                  onPrintBarcode={handlePrintBarcodeShortcut}
                  onEdit={openModal}
                  onDelete={handleDelete}
                  onMouseEnter={() => setActiveRowIndex(idx)}
                />
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls */}
        <div className="p-4 border-t border-[#141414]/5 flex flex-col sm:flex-row items-center justify-between gap-4 bg-[#141414]/2">
          <div className="text-xs text-[#141414]/60 font-medium">
            Showing <span className="font-bold text-[#141414]">{totalItems === 0 ? 0 : ((currentPage - 1) * itemsPerPage) + 1}</span> to <span className="font-bold text-[#141414]">{Math.min(currentPage * itemsPerPage, totalItems)}</span> of <span className="font-bold text-[#141414]">{totalItems}</span> matching products
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[10px] text-[#141414]/60 uppercase font-black tracking-wider">Show:</span>
            <select
              value={itemsPerPage}
              onChange={(e) => {
                setItemsPerPage(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="px-3 py-1.5 bg-white border border-[#141414]/10 rounded-lg text-xs font-bold focus:outline-none"
            >
              <option value={25}>25 Rows</option>
              <option value={50}>50 Rows</option>
              <option value={100}>100 Rows</option>
              <option value={200}>200 Rows</option>
            </select>
            
            <div className="flex gap-1">
              <button
                disabled={currentPage === 1 || isLoading}
                onClick={() => setCurrentPage(prev => Math.max(1, prev - 1))}
                className="px-3 py-1.5 bg-white border border-[#141414]/10 text-xs font-bold rounded-lg hover:bg-gray-50 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                ◀ Prev
              </button>
              <div className="px-3 py-1.5 bg-[#141414] text-white text-xs font-mono font-bold rounded-lg">
                PAGE {currentPage}
              </div>
              <button
                disabled={currentPage >= totalPages || isLoading}
                onClick={() => setCurrentPage(prev => Math.min(totalPages, prev + 1))}
                className="px-3 py-1.5 bg-white border border-[#141414]/10 text-xs font-bold rounded-lg hover:bg-gray-50 transition active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next ▶
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {activeTab === 'barcode-studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Controls Panel (Left) */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-6 space-y-6">
            <div className="flex items-center gap-2 border-b border-[#141414]/5 pb-3">
              <Barcode className="text-emerald-600" size={18} />
              <h2 className="text-xs font-bold uppercase tracking-wider text-[#141414]">Label Customization Workshop</h2>
            </div>

            {/* Item Selector */}
            <div className="space-y-1">
              <label className="text-[10px] font-bold text-[#141414]/40 uppercase block">Active Target Asset</label>
              <select 
                value={selectedItem?.id || ''} 
                onChange={(e) => {
                  const found = items.find(itm => itm.id === e.target.value);
                  if (found) setSelectedItem(found);
                }}
                className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none"
              >
                <option value="">-- Choose Item from Inventory --</option>
                {items.map(itm => (
                  <option key={itm.id} value={itm.id}>
                    {itm.name} {itm.nameAr ? `(${itm.nameAr})` : ''} - [SKU: {itm.code}]
                  </option>
                ))}
              </select>
            </div>

            {/* Design Presets Buttons */}
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-[#141414]/40 uppercase block">Quick Label Target Size Presets</label>
              <div className="grid grid-cols-2 gap-2">
                <button 
                  type="button"
                  onClick={() => {
                    setBarcodePreset('classic');
                    setLabelWidth(300);
                    setLabelHeight(160);
                    setBarcodeScale(1.4);
                    setBarcodeHeight(48);
                    setFontSizeScale(1.0);
                    setShowItemName(true);
                    setShowItemCode(true);
                    setShowItemPrice(true);
                    setShowBrand(false);
                  }}
                  className={cn(
                    "px-3 py-2 text-[10px] font-bold uppercase rounded-lg border transition-all cursor-pointer",
                    barcodePreset === 'classic' ? "bg-[#141414] text-white border-transparent" : "bg-white text-[#141414] border-[#141414]/10 hover:bg-[#141414]/2"
                  )}
                >
                  Thermal (38x25mm)
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setBarcodePreset('elegant');
                    setLabelWidth(360);
                    setLabelHeight(210);
                    setBarcodeScale(1.6);
                    setBarcodeHeight(56);
                    setFontSizeScale(1.1);
                    setShowItemName(true);
                    setShowItemCode(true);
                    setShowItemPrice(true);
                    setShowBrand(true);
                  }}
                  className={cn(
                    "px-3 py-2 text-[10px] font-bold uppercase rounded-lg border transition-all cursor-pointer",
                    barcodePreset === 'elegant' ? "bg-[#141414] text-white border-transparent" : "bg-white text-[#141414] border-[#141414]/10 hover:bg-[#141414]/2"
                  )}
                >
                  Standard Retail
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setBarcodePreset('retail');
                    setLabelWidth(380);
                    setLabelHeight(240);
                    setBarcodeScale(1.8);
                    setBarcodeHeight(64);
                    setFontSizeScale(1.2);
                    setShowItemName(true);
                    setShowItemCode(true);
                    setShowItemPrice(true);
                    setShowBrand(true);
                  }}
                  className={cn(
                    "px-3 py-2 text-[10px] font-bold uppercase rounded-lg border transition-all cursor-pointer",
                    barcodePreset === 'retail' ? "bg-[#141414] text-white border-transparent" : "bg-white text-[#141414] border-[#141414]/10 hover:bg-[#141414]/2"
                  )}
                >
                  Bold Price Tag
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setBarcodePreset('compact');
                    setLabelWidth(220);
                    setLabelHeight(110);
                    setBarcodeScale(1.0);
                    setBarcodeHeight(34);
                    setFontSizeScale(0.85);
                    setShowItemName(true);
                    setShowItemCode(true);
                    setShowItemPrice(false);
                    setShowBrand(false);
                  }}
                  className={cn(
                    "px-3 py-2 text-[10px] font-bold uppercase rounded-lg border transition-all cursor-pointer",
                    barcodePreset === 'compact' ? "bg-[#141414] text-white border-transparent" : "bg-white text-[#141414] border-[#141414]/10 hover:bg-[#141414]/2"
                  )}
                >
                  Micro / Jewelry Tag
                </button>
              </div>
            </div>

            {/* Size Sliders */}
            <div className="space-y-4 border-t border-[#141414]/5 pt-4">
              <h3 className="text-[10px] font-bold uppercase text-[#141414]/50">Engineered Dimensions (Custom Size Control)</h3>
              
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-bold">
                  <span className="text-[#141414]/60 uppercase">Label Width</span>
                  <span>{labelWidth}px</span>
                </div>
                <input 
                  type="range" min="150" max="400" step="5" value={labelWidth} 
                  onChange={(e) => setLabelWidth(Number(e.target.value))}
                  className="w-full accent-[#141414]"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-bold">
                  <span className="text-[#141414]/60 uppercase">Label Height</span>
                  <span>{labelHeight}px</span>
                </div>
                <input 
                  type="range" min="90" max="280" step="5" value={labelHeight} 
                  onChange={(e) => setLabelHeight(Number(e.target.value))}
                  className="w-full accent-[#141414]"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-[9px] font-bold">
                    <span className="text-[#141414]/60 uppercase">Line Thickness</span>
                    <span>{barcodeScale}d</span>
                  </div>
                  <input 
                    type="range" min="0.8" max="2.5" step="0.1" value={barcodeScale} 
                    onChange={(e) => setBarcodeScale(Number(e.target.value))}
                    className="w-full accent-[#141414]"
                  />
                </div>
                <div className="space-y-1">
                  <div className="flex justify-between text-[9px] font-bold">
                    <span className="text-[#141414]/60 uppercase">Barcode Height</span>
                    <span>{barcodeHeight}px</span>
                  </div>
                  <input 
                    type="range" min="20" max="100" step="2" value={barcodeHeight} 
                    onChange={(e) => setBarcodeHeight(Number(e.target.value))}
                    className="w-full accent-[#141414]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-[10px] font-bold">
                  <span className="text-[#141414]/60 uppercase">Font Size Scaling Factor</span>
                  <span>{(fontSizeScale * 100).toFixed(0)}%</span>
                </div>
                <input 
                  type="range" min="0.6" max="1.6" step="0.05" value={fontSizeScale} 
                  onChange={(e) => setFontSizeScale(Number(e.target.value))}
                  className="w-full accent-[#141414]"
                />
              </div>
            </div>

            {/* Layout Toggles */}
            <div className="space-y-3 border-t border-[#141414]/5 pt-4">
              <h3 className="text-[10px] font-bold uppercase text-[#141414]/50">Active Layout Elements</h3>
              
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" checked={showItemName} 
                    onChange={(e) => setShowItemName(e.target.checked)} 
                    className="rounded border-[#141414]/20 text-[#141414] focus:ring-0 accent-black cursor-pointer"
                  />
                  <span className="text-[11px] font-medium text-[#141414]/70">Item Name</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" checked={showItemCode} 
                    onChange={(e) => setShowItemCode(e.target.checked)} 
                    className="rounded border-[#141414]/20 text-[#141414] focus:ring-0 accent-black cursor-pointer"
                  />
                  <span className="text-[11px] font-medium text-[#141414]/70">SKU Code / Target</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" checked={showItemPrice} 
                    onChange={(e) => setShowItemPrice(e.target.checked)} 
                    className="rounded border-[#141414]/20 text-[#141414] focus:ring-0 accent-black cursor-pointer"
                  />
                  <span className="text-[11px] font-medium text-[#141414]/70">Selling Price</span>
                </label>

                <label className="flex items-center gap-2 cursor-pointer">
                  <input 
                    type="checkbox" checked={showBrand} 
                    onChange={(e) => setShowBrand(e.target.checked)} 
                    className="rounded border-[#141414]/20 text-[#141414] focus:ring-0 accent-black cursor-pointer"
                  />
                  <span className="text-[11px] font-medium text-[#141414]/70">Brand Name</span>
                </label>
              </div>

              {/* Custom Store Header Text Input */}
              <div className="space-y-1 pt-2">
                <label className="text-[9px] font-bold text-[#141414]/40 uppercase block">Custom Header Slogan</label>
                <input 
                  type="text" value={companyHeader} 
                  onChange={(e) => setCompanyHeader(e.target.value)}
                  placeholder="e.g. IQ TRADE COMPANY"
                  className="w-full px-3 py-2 bg-[#141414]/2 border border-[#141414]/10 rounded-lg text-xs"
                />
              </div>
            </div>

            {/* Print Quantity Grid Controls */}
            <div className="space-y-3 border-t border-[#141414]/5 pt-4">
              <h3 className="text-[10px] font-bold uppercase text-[#141414]/50">Print Job Properties</h3>
              <div className="flex gap-4 items-center">
                <div className="flex-1 space-y-1">
                  <label className="text-[9px] font-bold text-[#141414]/40 uppercase block">Copies to Print</label>
                  <input 
                    type="number" min="1" max="500" value={printCopies} 
                    onChange={(e) => setPrintCopies(Math.max(1, Number(e.target.value)))}
                    className="w-full px-3 py-2 bg-[#141414]/2 border border-[#141414]/10 rounded-lg text-xs font-bold font-mono"
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <label className="text-[9px] font-bold text-[#141414]/40 uppercase block">Labels Output</label>
                  <div className="text-xs font-bold text-emerald-600 bg-emerald-50 px-2 py-2 rounded border border-emerald-100 uppercase text-center font-mono">
                    {printCopies} LABELS
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Live Preview (Right) */}
          <div className="lg:col-span-7 bg-white rounded-2xl border border-[#141414]/5 shadow-sm p-8 flex flex-col items-center justify-between min-h-[500px]">
            <div className="w-full border-b border-[#141414]/5 pb-3 mb-6 flex justify-between items-center">
              <span className="text-xs font-bold uppercase text-[#141414]/40">Active Live WYSIWYG PREVIEW</span>
              <span className="text-[10px] font-mono bg-[#141414]/5 text-[#141414] px-2 py-0.5 rounded uppercase">
                {labelWidth} × {labelHeight} PX
              </span>
            </div>

            {/* Live Design Card */}
            {selectedItem ? (
              <div 
                id="live-barcode-preview-card"
                className={cn(
                  "box-border relative flex flex-col justify-between p-4 overflow-hidden shadow-md select-none mx-auto",
                  barcodePreset === 'classic' && "bg-white border border-[#141414]/20 text-black",
                  barcodePreset === 'elegant' && "bg-white border-2 border-slate-800 text-slate-900 rounded-lg",
                  barcodePreset === 'retail' && "bg-white border-2 border-red-600 text-slate-900 rounded-lg",
                  barcodePreset === 'compact' && "bg-white border border-[#141414]/10 text-black rounded"
                )}
                style={{
                  width: `${labelWidth}px`,
                  height: `${labelHeight}px`,
                }}
              >
                {/* Header Banner for Retail */}
                {barcodePreset === 'retail' && (
                  <div className="absolute top-0 left-0 right-0 bg-red-600 text-white text-[9px] font-black tracking-widest text-center uppercase py-0.5">
                    {companyHeader || 'RETAIL OUTLET'}
                  </div>
                )}

                {/* Main Label Details */}
                <div className="space-y-1 block w-full mt-2">
                  {/* Top Header text */}
                  {barcodePreset !== 'retail' && companyHeader && (
                    <div className="text-[8px] tracking-wider uppercase opacity-40 font-mono text-center mb-0.5 font-bold">
                      {companyHeader}
                    </div>
                  )}

                  {/* Brand Tag flag */}
                  {showBrand && selectedItem.brandName && (
                    <div className="flex justify-start">
                      <span className="text-[8px] font-bold uppercase bg-[#141414]/5 px-1.5 py-0.5 rounded text-[#141414]/60 font-mono tracking-wider">
                        ★ {selectedItem.brandName}
                      </span>
                    </div>
                  )}

                  {/* English Header name */}
                  {showItemName && (
                    <div 
                      className="font-bold uppercase tracking-tight text-center leading-none"
                      style={{ fontSize: `${12 * fontSizeScale}px` }}
                    >
                      {selectedItem.name}
                    </div>
                  )}
                  {/* Arabic Description below */}
                  {showItemName && selectedItem.nameAr && (
                    <div 
                      className="font-black text-center leading-tight tracking-wider"
                      style={{ fontSize: `${11 * fontSizeScale}px` }}
                      dir="rtl"
                    >
                      {selectedItem.nameAr}
                    </div>
                  )}
                </div>

                {/* Middle Barcode SVG representation */}
                <div className="flex flex-col items-center justify-center my-1 w-full overflow-hidden">
                  {(() => {
                    const bcStr = selectedItem.barcode || selectedItem.code || 'ITEM';
                    const barcodeData = renderCode39(bcStr, barcodeScale, barcodeHeight);
                    return (
                      <div className="flex flex-col items-center">
                        <svg 
                          width={barcodeData.svgWidth} 
                          height={barcodeHeight}
                          className="text-black"
                        >
                          {barcodeData.elements}
                        </svg>
                        {showItemCode && (
                          <div className="text-[9px] font-mono tracking-[4px] font-bold text-center uppercase mt-1">
                            {bcStr}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Bottom Footer Price Information */}
                <div className="flex justify-between items-end w-full pt-1 border-t border-[#141414]/5 mt-auto">
                  <div className="flex flex-col text-left">
                    <span className="text-[8px] tracking-tight text-[#141414]/40 font-mono uppercase font-bold">SKU Code</span>
                    <span className="text-[10px] font-mono font-bold text-[#141414] uppercase leading-none">{selectedItem.code}</span>
                  </div>

                  {showItemPrice && (
                    <div className="flex flex-col text-right">
                      <span className="text-[8px] tracking-tight text-red-600 font-bold uppercase leading-none">Net Price</span>
                      <span className="text-sm font-black font-mono text-red-600 italic leading-none mt-0.5">
                        {formatCurrency(selectedItem.salePrice)}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-[#141414]/40 py-12 gap-2">
                <AlertCircle size={32} />
                <span className="text-sm font-bold">Select or Index an Item to Inspect Barcodes</span>
              </div>
            )}

            {/* Print Action Buttons */}
            <div className="w-full flex gap-4 mt-8 border-t border-[#141414]/5 pt-6 justify-center">
              <button 
                onClick={() => {
                  window.print();
                }}
                disabled={!selectedItem}
                className="flex items-center justify-center gap-3 bg-emerald-600 text-white text-xs font-bold px-8 py-4 rounded-xl cursor-pointer shadow-lg shadow-emerald-700/20 uppercase hover:scale-105 transition-all disabled:opacity-40"
              >
                <Barcode size={16} />
                Trigger Hardware Print Dialog (Ctrl+P)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dynamic Hidden Printable Grid for Label Printers / Sheets */}
      {selectedItem && (
        <div id="barcode-print-sheet" className="hidden">
          {Array.from({ length: printCopies }).map((_, index) => (
            <div 
              key={index}
              className={cn(
                "box-border relative flex flex-col justify-between p-4 overflow-hidden border m-1",
                barcodePreset === 'classic' && "bg-white border-[#141414]/30 text-black",
                barcodePreset === 'elegant' && "bg-white border-2 border-slate-800 text-slate-900 rounded-lg",
                barcodePreset === 'retail' && "bg-white border-2 border-red-600 text-slate-900 rounded-lg",
                barcodePreset === 'compact' && "bg-white border border-[#141414]/20 text-black rounded"
              )}
              style={{
                width: `${labelWidth}px`,
                height: `${labelHeight}px`,
                pageBreakInside: 'avoid',
              }}
            >
              {/* Header Banner for Retail */}
              {barcodePreset === 'retail' && (
                <div className="absolute top-0 left-0 right-0 bg-red-600 text-white text-[9px] font-black tracking-widest text-center uppercase py-0.5">
                  {companyHeader || 'RETAIL OUTLET'}
                </div>
              )}

              {/* Main Label Details */}
              <div className="space-y-1 block w-full mt-2">
                {/* Top Header text */}
                {barcodePreset !== 'retail' && companyHeader && (
                  <div className="text-[8px] tracking-wider uppercase opacity-50 font-mono text-center mb-0.5 font-bold">
                    {companyHeader}
                  </div>
                )}

                {/* Brand Tag flag */}
                {showBrand && selectedItem.brandName && (
                  <div className="flex justify-start">
                    <span className="text-[8px] font-bold uppercase bg-[#141414]/5 px-1.5 py-0.5 rounded text-[#141414]/60 font-mono tracking-wider">
                      ★ {selectedItem.brandName}
                    </span>
                  </div>
                )}

                {/* English Header name */}
                {showItemName && (
                  <div 
                    className="font-bold uppercase tracking-tight text-center leading-none"
                    style={{ fontSize: `${12 * fontSizeScale}px` }}
                  >
                    {selectedItem.name}
                  </div>
                )}

                {/* Arabic Description below */}
                {showItemName && selectedItem.nameAr && (
                  <div 
                    className="font-black text-center leading-tight tracking-wider"
                    style={{ fontSize: `${11 * fontSizeScale}px` }}
                    dir="rtl"
                  >
                    {selectedItem.nameAr}
                  </div>
                )}
              </div>

              {/* Middle Barcode SVG representation */}
              <div className="flex flex-col items-center justify-center my-1 w-full overflow-hidden">
                {(() => {
                  const bcStr = selectedItem.barcode || selectedItem.code || 'ITEM';
                  const barcodeData = renderCode39(bcStr, barcodeScale, barcodeHeight);
                  return (
                    <div className="flex flex-col items-center">
                      <svg 
                        width={barcodeData.svgWidth} 
                        height={barcodeHeight}
                        className="text-black"
                      >
                        {barcodeData.elements}
                      </svg>
                      {showItemCode && (
                        <div className="text-[9px] font-mono tracking-[4px] font-bold text-center uppercase mt-1">
                          {bcStr}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Bottom Footer Price Information */}
              <div className="flex justify-between items-end w-full pt-1 border-t border-[#141414]/5 mt-auto">
                <div className="flex flex-col text-left">
                  <span className="text-[8px] tracking-tight text-[#141414]/40 font-mono uppercase font-bold">SKU Code</span>
                  <span className="text-[10px] font-mono font-bold text-[#141414] uppercase leading-none">{selectedItem.code}</span>
                </div>

                {showItemPrice && (
                  <div className="flex flex-col text-right">
                    <span className="text-[8px] tracking-tight text-red-600 font-bold uppercase leading-none">Net Price</span>
                    <span className="text-sm font-black font-mono text-red-600 italic leading-none mt-0.5">
                      {formatCurrency(selectedItem.salePrice)}
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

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
                    <p className="text-[10px] font-mono text-white/50 italic">INVENTORY_NODE_DELETE</p>
                  </div>
                </div>
                <button onClick={() => setDeleteConfirmId(null)} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <div className="p-8 space-y-4">
                <p className="text-sm font-semibold text-[#141414]/85">
                  Are you absolutely sure you want to permanently delete this item from the catalog?
                </p>
                <p className="text-xs text-red-600 bg-red-50 p-3 rounded-xl border border-red-200">
                  ⚠️ This action cannot be undone and will affect inventory reports and prior reference logs.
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
                        await deleteDoc(doc(db, 'items', idToDelete));
                        fetchItems();
                      } catch (error: any) {
                        console.error("Delete failed: ", error);
                        let msg = error.message || "Failed to delete item.";
                        if (msg.includes('{"error":')) {
                          try {
                            const parsed = JSON.parse(msg);
                            if (parsed && parsed.error) {
                              msg = parsed.error;
                            }
                          } catch (e) {
                            // ignore
                          }
                        }
                        alert(msg);
                      }
                    }} 
                    className="flex-1 py-3 text-xs font-bold uppercase bg-red-600 hover:bg-red-700 text-white transition-all cursor-pointer rounded-xl border-2 border-red-600 shadow-md shadow-red-600/15"
                  >
                    Delete Asset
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
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-[#141414]/10"
            >
              <div className="bg-[#141414] p-6 flex justify-between items-center text-white">
                <div className="flex items-center gap-3">
                  <Package size={24} className="text-blue-400" />
                  <div>
                    <h2 className="text-lg font-bold uppercase italic">{editingItem ? 'Edit Asset Parameters' : 'Catalog New Item'}</h2>
                    <p className="text-[10px] font-mono text-white/40 italic">INVENTORY_NODE_CFG</p>
                  </div>
                </div>
                <button onClick={closeModal} className="cursor-pointer hover:text-white/80"><X size={24} /></button>
              </div>

              <form onSubmit={handleSubmit} className="p-8 space-y-6 overflow-y-auto max-h-[80vh]">
                <div className="grid grid-cols-3 gap-8">
                  {/* Left Column: Primary Identity */}
                  <div className="col-span-2 space-y-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">SKU Code</label>
                        <input 
                          autoFocus
                          ref={codeRef}
                          required type="text" value={formData.code} onChange={(e) => setFormData({...formData, code: e.target.value})}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              nameArRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-mono font-bold focus:outline-none focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block text-right">الوصف باللغة العربية (Arabic Description)</label>
                        <input 
                          ref={nameArRef}
                          type="text" value={formData.nameAr} onChange={(e) => setFormData({...formData, nameAr: e.target.value})}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              nameRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none text-right font-medium focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                          placeholder="الاسم بالعربي..."
                          dir="rtl"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Full Asset Name (English)</label>
                      <div className="relative">
                        <input 
                          ref={nameRef}
                          required type="text" value={formData.name} 
                          onChange={(e) => setFormData({...formData, name: e.target.value})}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              barcodeRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm font-bold focus:outline-none focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                          placeholder="Item name..."
                        />
                        <button 
                          type="button"
                          onClick={handleAutoTranslate}
                          disabled={isTranslating}
                          className="absolute right-2 top-1/2 -translate-y-1/2 p-2 hover:bg-[#141414]/5 rounded-lg text-blue-600 disabled:opacity-50"
                        >
                          {isTranslating ? <RefreshCw size={16} className="animate-spin" /> : <Wand2 size={16} />}
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Barcode / UPC</label>
                        <div className="relative">
                          <input 
                            ref={barcodeRef}
                            type="text" value={formData.barcode} onChange={(e) => setFormData({...formData, barcode: e.target.value})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                unitRef.current?.focus();
                              }
                            }}
                            className="w-full pl-4 pr-10 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm focus:outline-none focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                          />
                          <button 
                            type="button" 
                            onClick={generateBarcode}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-2 hover:bg-[#141414]/5 rounded-lg text-blue-600"
                          >
                            <Barcode size={16} />
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Base Unit</label>
                        <select 
                          ref={unitRef}
                          value={formData.unit} onChange={(e) => setFormData({...formData, unit: e.target.value})}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              categoryRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm focus:outline-none font-bold focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                        >
                          <option value="PCS">PCS</option>
                          {units.map(unit => (
                            <option key={unit.id} value={unit.name}>{unit.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Category</label>
                        <select 
                          ref={categoryRef}
                          value={formData.category} onChange={(e) => setFormData({...formData, category: e.target.value})}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              brandRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm focus:outline-none font-bold focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                        >
                          <option value="General">General</option>
                          {categories.map(cat => (
                            <option key={cat.id} value={cat.name}>{cat.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Brand</label>
                        <select 
                          ref={brandRef}
                          value={formData.brand} 
                          onChange={(e) => {
                            const b = brands.find(br => br.id === e.target.value);
                            setFormData({...formData, brand: e.target.value, brandName: b ? b.name : ''});
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              supplierRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm focus:outline-none font-bold focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                        >
                          <option value="">No Brand</option>
                          {brands.map(b => (
                            <option key={b.id} value={b.id}>{b.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-[#141414]/40 uppercase mb-1 block">Supplier</label>
                        <select 
                          ref={supplierRef}
                          value={formData.supplierId} 
                          onChange={(e) => {
                            const s = suppliers.find(su => su.id === e.target.value);
                            setFormData({...formData, supplierId: e.target.value, supplierName: s ? s.name : ''});
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              purchasePriceRef.current?.focus();
                            }
                          }}
                          className="w-full px-4 py-3 bg-[#141414]/2 border border-[#141414]/10 rounded-xl text-sm focus:outline-none font-bold focus:bg-white focus:ring-1 focus:ring-black/10 transition-all"
                        >
                          <option value="">Select Supplier</option>
                          {suppliers.map(s => (
                            <option key={s.id} value={s.id}>{s.name}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="pt-4 border-t border-[#141414]/5">
                      <div className="bg-[#141414]/2 rounded-2xl p-4 grid grid-cols-3 gap-6">
                        <div>
                          <label className="text-[8px] font-black text-[#141414]/30 uppercase mb-2 block tracking-widest text-[#2c3e50]">Profit Margin %</label>
                          <div className="text-2xl font-black text-green-600 italic">
                            {formData.salePrice > 0 ? (((formData.salePrice - formData.purchasePrice) / formData.salePrice) * 100).toFixed(1) : '0.0'}%
                          </div>
                        </div>
                        <div>
                          <label className="text-[8px] font-black text-[#141414]/30 uppercase mb-2 block tracking-widest text-[#2c3e50]">Markup %</label>
                          <div className="text-2xl font-black text-blue-600 italic">
                            {formData.purchasePrice > 0 ? (((formData.salePrice - formData.purchasePrice) / formData.purchasePrice) * 100).toFixed(1) : '0.0'}%
                          </div>
                        </div>
                        <div>
                          <label className="text-[8px] font-black text-[#141414]/30 uppercase mb-2 block tracking-widest text-[#2c3e50]">Profit / Unit</label>
                          <div className="text-2xl font-black text-[#141414] italic">
                            {formatCurrency(formData.salePrice - formData.purchasePrice)}
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Financials & Stock */}
                  <div className="space-y-4">
                    <div className="p-4 bg-blue-50 rounded-2xl border border-blue-100 space-y-4">
                      <h3 className="text-[10px] font-bold text-blue-700 uppercase flex items-center gap-2">
                        <DollarSign size={12} /> Valuation Details
                      </h3>
                      <div className="space-y-3">
                        <div>
                          <label className="text-[10px] font-bold text-blue-600/60 uppercase mb-1 block">Purchase Price</label>
                          <input 
                            ref={purchasePriceRef}
                            required type="number" step="0.01" value={formData.purchasePrice} onChange={(e) => setFormData({...formData, purchasePrice: Number(e.target.value)})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                salePriceRef.current?.focus();
                              }
                            }}
                            className="w-full px-4 py-3 bg-white border border-blue-200 rounded-xl text-sm font-bold text-blue-700"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-blue-600/60 uppercase mb-1 block">Selling Price</label>
                          <input 
                            ref={salePriceRef}
                            required type="number" step="0.01" value={formData.salePrice} onChange={(e) => setFormData({...formData, salePrice: Number(e.target.value)})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                vatRateRef.current?.focus();
                              }
                            }}
                            className="w-full px-4 py-3 bg-white border border-blue-200 rounded-xl text-sm font-bold text-blue-700"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-blue-600/60 uppercase mb-1 block">VAT Rate</label>
                          <select 
                            ref={vatRateRef}
                            value={formData.vatRate} onChange={(e) => setFormData({...formData, vatRate: Number(e.target.value)})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                minStockRef.current?.focus();
                              }
                            }}
                            className="w-full px-4 py-3 bg-white border border-blue-200 rounded-xl text-sm font-bold text-blue-700 focus:outline-none"
                          >
                            <option value={5}>VAT @ 5%</option>
                            <option value={0}>VAT @ 0%</option>
                          </select>
                        </div>
                      </div>
                    </div>

                    <div className="p-4 bg-orange-50 rounded-2xl border border-orange-100 space-y-4">
                      <h3 className="text-[10px] font-bold text-orange-700 uppercase flex items-center gap-2">
                        <Package size={12} /> Inventory Ops
                      </h3>
                      <div className="space-y-3">
                        <div>
                          <label className="text-[10px] font-bold text-orange-600/60 uppercase mb-1 block">Min Alert Level</label>
                          <input 
                            ref={minStockRef}
                            required type="number" value={formData.minStock} onChange={(e) => setFormData({...formData, minStock: Number(e.target.value)})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                currentStockRef.current?.focus();
                              }
                            }}
                            className="w-full px-4 py-3 bg-white border border-orange-200 rounded-xl text-sm font-bold text-orange-700"
                          />
                        </div>
                        <div>
                          <label className="text-[10px] font-bold text-orange-600/60 uppercase mb-1 block">Opening Stock</label>
                          <input 
                            ref={currentStockRef}
                            required type="number" value={formData.currentStock} onChange={(e) => setFormData({...formData, currentStock: Number(e.target.value)})}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSubmit(e);
                              }
                            }}
                            className="w-full px-4 py-3 bg-white border border-orange-200 rounded-xl text-sm font-bold text-orange-700"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4 sticky bottom-0 bg-white border-t border-[#141414]/5 mt-4 pt-4 pb-2">
                  <button type="button" onClick={closeModal} className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414]/5 text-[#141414] hover:bg-[#141414]/10 transition-colors uppercase cursor-pointer">Discard</button>
                  <button type="submit" className="flex-1 px-6 py-4 rounded-xl text-xs font-bold bg-[#141414] text-white hover:bg-[#141414]/90 shadow-lg shadow-black/20 transition-all uppercase cursor-pointer">Commit Records (Save)</button>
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
              className="absolute inset-0 bg-black/60 backdrop-blur-[4px]"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-2xl bg-white border border-[#141414]/10 rounded-3xl shadow-2xl overflow-hidden z-10"
            >
              <div className="bg-[#141414] p-6 flex justify-between items-center text-white">
                <div>
                  <h2 className="text-xl font-bold tracking-tight">Duplicate Items resolution</h2>
                  <p className="text-xs opacity-60 mt-1">
                    Conflict {currentConflictIdx + 1} of {excelConflicts.length}
                  </p>
                </div>
                <button 
                  onClick={() => {
                    setExcelConflicts([]);
                    setCurrentConflictIdx(-1);
                  }} 
                  className="hover:rotate-90 transition-transform cursor-pointer text-white opacity-80 hover:opacity-100"
                >
                  <X size={24} strokeWidth={2} />
                </button>
              </div>

              <div className="p-8 space-y-6 max-h-[75vh] overflow-y-auto">
                <div>
                  <h3 className="text-xs font-bold text-red-600 uppercase tracking-widest mb-2">A conflict was detected for candidate:</h3>
                  <div className="p-4 bg-red-50 border border-red-200 rounded-2xl text-red-700 text-sm font-bold">
                    Detected duplicate on Name, Code, or Barcode: <span className="underline font-black">"{excelConflicts[currentConflictIdx].newItemData.name}"</span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-6">
                  {/* Existing Record */}
                  <div className="p-5 border border-[#141414]/5 bg-[#141414]/2 rounded-2xl space-y-4">
                    <span className="text-[10px] font-bold text-[#141414] opacity-40 uppercase tracking-widest block">CURRENT SYSTEM DATABASE</span>
                    <div className="space-y-3 text-xs">
                      <div><strong className="block text-[9px] opacity-40 uppercase">NAME:</strong> <span className="font-semibold text-gray-800">{excelConflicts[currentConflictIdx].existingItem.name}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase">ARABIC:</strong> <span className="font-semibold text-gray-800">{excelConflicts[currentConflictIdx].existingItem.nameAr || '---'}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase">SKU CODE:</strong> <span className="font-mono text-xs bg-gray-200 px-1.5 py-0.5 rounded text-gray-700">{excelConflicts[currentConflictIdx].existingItem.code}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase">BARCODE:</strong> <span className="font-mono text-xs text-gray-700">{excelConflicts[currentConflictIdx].existingItem.barcode || '---'}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase">CATEGORY / UNIT:</strong> <span className="text-gray-700">{excelConflicts[currentConflictIdx].existingItem.category} | {excelConflicts[currentConflictIdx].existingItem.unit}</span></div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#141414]/5">
                        <div><strong className="block text-[9px] opacity-40 uppercase">BUY PRICE:</strong> <span className="font-semibold text-red-600">{formatCurrency(excelConflicts[currentConflictIdx].existingItem.purchasePrice)}</span></div>
                        <div><strong className="block text-[9px] opacity-40 uppercase">SELL PRICE:</strong> <span className="font-semibold text-emerald-600">{formatCurrency(excelConflicts[currentConflictIdx].existingItem.salePrice)}</span></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#141414]/5">
                        <div><strong className="block text-[9px] opacity-40 uppercase">MIN STOCK:</strong> <span className="font-semibold text-gray-700">{excelConflicts[currentConflictIdx].existingItem.minStock}</span></div>
                        <div><strong className="block text-[9px] opacity-40 uppercase">STOCK LEVEL:</strong> <span className="font-semibold text-blue-600">{excelConflicts[currentConflictIdx].existingItem.currentStock}</span></div>
                      </div>
                    </div>
                  </div>

                  {/* New Record */}
                  <div className="p-5 border border-emerald-500/25 bg-emerald-50/10 rounded-2xl space-y-4">
                    <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest block">EXCEL CANDIDATE RECORD</span>
                    <div className="space-y-3 text-xs">
                      <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">NAME:</strong> <span className="font-semibold text-emerald-900">{excelConflicts[currentConflictIdx].newItemData.name}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">ARABIC:</strong> <span className="font-semibold text-emerald-900">{excelConflicts[currentConflictIdx].newItemData.nameAr || '---'}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">SKU CODE:</strong> <span className="font-mono text-xs bg-emerald-100 text-emerald-800 px-1.5 py-0.5 rounded">{excelConflicts[currentConflictIdx].newItemData.code}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">BARCODE:</strong> <span className="font-mono text-xs text-emerald-800">{excelConflicts[currentConflictIdx].newItemData.barcode || '---'}</span></div>
                      <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">CATEGORY / UNIT:</strong> <span className="text-emerald-800">{excelConflicts[currentConflictIdx].newItemData.category} | {excelConflicts[currentConflictIdx].newItemData.unit}</span></div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-500/10">
                        <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">BUY PRICE:</strong> <span className="font-semibold text-red-600">{formatCurrency(excelConflicts[currentConflictIdx].newItemData.purchasePrice)}</span></div>
                        <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">SELL PRICE:</strong> <span className="font-semibold text-emerald-600">{formatCurrency(excelConflicts[currentConflictIdx].newItemData.salePrice)}</span></div>
                      </div>
                      <div className="grid grid-cols-2 gap-2 pt-2 border-t border-emerald-500/10">
                        <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">MIN STOCK:</strong> <span className="font-semibold text-emerald-800">{excelConflicts[currentConflictIdx].newItemData.minStock}</span></div>
                        <div><strong className="block text-[9px] opacity-40 uppercase text-emerald-600">STOCK LEVEL:</strong> <span className="font-semibold text-blue-600">{excelConflicts[currentConflictIdx].newItemData.currentStock}</span></div>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4 border-t border-[#141414]/5">
                  <button
                    type="button"
                    onClick={() => resolveCurrentConflict('skip')}
                    className="flex-1 px-6 py-4 border border-[#141414]/10 rounded-2xl hover:bg-gray-50 text-xs font-bold uppercase tracking-wider cursor-pointer"
                  >
                    Skip &amp; Keep Current
                  </button>
                  <button
                    type="button"
                    onClick={() => resolveCurrentConflict('replace')}
                    className="flex-1 px-6 py-4 bg-emerald-700 text-white hover:bg-emerald-600 rounded-2xl text-xs font-bold uppercase tracking-wider cursor-pointer shadow-lg shadow-emerald-700/20"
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
