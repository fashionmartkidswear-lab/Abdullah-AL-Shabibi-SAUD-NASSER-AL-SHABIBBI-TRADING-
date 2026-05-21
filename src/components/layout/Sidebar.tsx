import React, { useState } from 'react';
import { 
  LayoutDashboard, 
  Database, 
  CircleDollarSign, 
  ShoppingCart, 
  Package, 
  FileText, 
  Settings, 
  LogOut,
  ChevronDown,
  ChevronRight,
  Users,
  Truck,
  Box,
  Tags,
  Ruler,
  TrendingUp,
  CreditCard,
  Wallet,
  Receipt
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { cn } from '../../lib/utils';
import { motion, AnimatePresence } from 'motion/react';

interface SidebarItemProps {
  key?: string | number;
  icon: React.ElementType;
  label: string;
  active?: boolean;
  onClick?: (id?: string) => void;
  children?: { label: string; id: string; }[];
  isOpen?: boolean;
  onToggle?: () => void;
  selectedSubId?: string;
}

const SidebarItem = ({ icon: Icon, label, active, onClick, children, isOpen, onToggle, selectedSubId }: SidebarItemProps) => {
  return (
    <div className="">
      <button
        onClick={() => children ? onToggle?.() : onClick?.()}
        className={cn(
          "w-full flex items-center justify-between px-4 py-3 border-b border-high-line text-xs font-bold uppercase tracking-wider transition-colors cursor-pointer",
          active && !children 
            ? "bg-high-ink text-high-bg" 
            : "text-high-ink hover:bg-high-ink hover:text-high-bg"
        )}
      >
        <div className="flex items-center gap-3">
          <Icon size={14} strokeWidth={2.5} />
          {label}
        </div>
        {children && (
          isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />
        )}
      </button>
      
      <AnimatePresence>
        {children && isOpen && (
          <motion.div
            initial={{ height: 0 }}
            animate={{ height: 'auto' }}
            exit={{ height: 0 }}
            className="overflow-hidden bg-black/5"
          >
            <div className="flex flex-col">
              {children.map((child) => (
                <button
                  key={child.id}
                  onClick={() => onClick && (onClick as any)(child.id)}
                  className={cn(
                    "w-full text-left px-10 py-2.5 text-[10px] font-bold uppercase tracking-widest border-b border-high-line transition-colors",
                    selectedSubId === child.id
                      ? "bg-high-ink text-high-bg"
                      : "text-high-ink/60 hover:text-high-ink hover:bg-black/5"
                  )}
                >
                  {child.label}
                </button>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export function Sidebar({ currentView, setView }: { currentView: string; setView: (v: string) => void }) {
  const { logout, user } = useAuth();
  const [openMenus, setOpenMenus] = useState<Record<string, boolean>>({
    sales: true,
  });

  const toggleMenu = (menu: string) => {
    setOpenMenus(prev => {
      // If clicking the currently open menu, toggle it off
      if (prev[menu]) {
        return {};
      }
      // Otherwise, close all and open the new one
      return { [menu]: true };
    });
  };

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { 
      id: 'master', 
      label: 'Master Collections', 
      icon: Database,
      children: [
        { label: 'Customers', id: 'customers' },
        { label: 'Suppliers', id: 'suppliers' },
        { label: 'Inventory Items', id: 'items' },
        { label: 'Categories', id: 'categories' },
        { label: 'Brands', id: 'brands' },
        { label: 'Measurement Units', id: 'units' },
      ]
    },
    { 
      id: 'sales', 
      label: 'Sales Invoicing', 
      icon: CircleDollarSign,
      children: [
        { label: 'New Invoice', id: 'new-invoice' },
        { label: 'Sales History', id: 'sales-history' },
        { label: 'Sales Returns', id: 'sales-returns' },
        { label: 'Credit Notes', id: 'credit-notes' },
        { label: 'Quotations', id: 'quotations' },
        { label: 'Delivery Notes', id: 'delivery-notes' },
      ]
    },
    { 
      id: 'purchase', 
      label: 'Supply Chain', 
      icon: ShoppingCart,
      children: [
        { label: 'Enter Purchase', id: 'new-purchase' },
        { label: 'Order History', id: 'purchase-history' },
        { label: 'Purchase Returns', id: 'purchase-returns' },
        { label: 'Debit Notes', id: 'debit-notes' },
      ]
    },
    { 
      id: 'inventory', 
      label: 'Stock Ledger', 
      icon: Package,
      children: [
        { label: 'Physical Count', id: 'stock-physical' },
        { label: 'Adjustments', id: 'stock-adjust' },
      ]
    },
    { 
      id: 'accounts', 
      label: 'Financial Node', 
      icon: Wallet,
      children: [
        { label: 'Receivables', id: 'acc-receivable' },
        { label: 'Receipt Voucher', id: 'receipt-voucher' },
        { label: 'Payables', id: 'acc-payable' },
        { label: 'Expense Log', id: 'acc-expenses' },
        { label: 'Bank Register', id: 'acc-cash' },
      ]
    },
    { 
      id: 'reports', 
      label: 'System Reports', 
      icon: FileText,
      children: [
        { label: 'Statements', id: 'statements' },
        { label: 'All Reports', id: 'all-reports' },
      ]
    },
    { id: 'settings', label: 'Parameters', icon: Settings },
  ];

  return (
    <div className="w-[200px] h-screen border-r-2 border-high-ink flex flex-col bg-high-sidebar">
      <div className="p-4 border-b-2 border-high-ink">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 bg-high-ink flex items-center justify-center text-high-bg font-bold text-lg">
            IQ
          </div>
          <div>
            <h1 className="text-xs font-bold text-high-ink uppercase tracking-tighter leading-none">IQ TRADE</h1>
            <p className="font-serif italic text-[9px] opacity-60">System Terminal</p>
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto custom-scrollbar">
        <div className="font-serif italic text-[10px] px-4 pt-4 pb-1 opacity-60 uppercase">Business Core</div>
        {navItems.map((item, idx) => (
          <React.Fragment key={item.id}>
            {idx === 1 && <div className="font-serif italic text-[10px] px-4 pt-4 pb-1 opacity-60 uppercase">Masters</div>}
            {idx === 6 && <div className="font-serif italic text-[10px] px-4 pt-4 pb-1 opacity-60 uppercase">System</div>}
            <SidebarItem
              icon={item.icon}
              label={item.label}
              active={currentView.startsWith(item.id)}
              isOpen={openMenus[item.id]}
              onToggle={() => toggleMenu(item.id)}
              children={item.children}
              selectedSubId={currentView}
              onClick={(subId) => setView(subId || item.id)}
            />
          </React.Fragment>
        ))}
      </div>

      <div className="p-2 bg-high-ink text-high-bg">
        <div className="flex items-center gap-2 mb-2 px-2">
          <div className="w-6 h-6 bg-high-bg/20 flex items-center justify-center text-[10px] font-bold">
            {user?.displayName?.charAt(0) || 'U'}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10px] font-bold truncate uppercase">{user?.displayName}</p>
          </div>
        </div>
        <button 
          onClick={logout}
          className="w-full flex items-center gap-2 text-[9px] font-bold text-red-400 hover:text-red-300 transition-colors py-1 px-2 cursor-pointer uppercase tracking-widest border border-white/10"
        >
          <LogOut size={10} />
          KILL SESSION
        </button>
      </div>
    </div>
  );
}
