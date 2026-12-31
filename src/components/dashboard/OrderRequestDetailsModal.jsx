import React from 'react';
import { X, ArrowLeft } from 'lucide-react';
import { formatMoney, parseMoneyValue } from '../../utils/financial';

export default function OrderRequestDetailsModal({ 
  order, 
  onClose,
  onBackToOrder 
}) {
  const rawOrder = order?.raw || order || {};
  const priceValue = parseMoneyValue(rawOrder.price ?? order?.price ?? rawOrder.amount ?? order?.amount);
  const amountText = priceValue !== null ? formatMoney(priceValue) : 'Pending quote';
  const currentOrder = {
    ...(order || {}),
    id: order?.id || rawOrder.id || '—',
    requestNote: order?.requestNote || rawOrder.requestNote || rawOrder.description || rawOrder.notes || 'No request note recorded.',
    measurementNote: order?.measurementNote || rawOrder.measurementNote || 'No measurements shared with this order.',
    service: order?.service || rawOrder.service || order?.title || rawOrder.title || 'Garment alteration',
    qty: order?.qty || rawOrder.qty || 1,
    amount: amountText,
    total: amountText
  };

  return (
    <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 z-50 overflow-y-auto select-none font-['Arial',sans-serif]">
      <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-slate-200/80 overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-200">
        
        {/* Header Bar matching Image 27 */}
        <div className="px-6 sm:px-7 pt-6 pb-4 flex items-start justify-between border-b border-slate-100">
          <div>
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Request details
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              Order {currentOrder.id}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-800 transition cursor-pointer"
          >
            <X className="w-5 h-5 stroke-[2]" />
          </button>
        </div>

        {/* Content Body matching Image 27 */}
        <div className="p-6 sm:p-7 space-y-5">
          {/* Customer Uploaded Photo */}
          {currentOrder.photo && (
            <div className="rounded-2xl overflow-hidden border border-slate-200 aspect-[16/9] w-full bg-slate-50 relative">
              <img 
                src={currentOrder.photo} 
                alt="Garment" 
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-2 right-2 bg-black/60 text-white text-[10px] px-2 py-0.5 rounded backdrop-blur-xs font-medium">
                Customer garment photo
              </span>
            </div>
          )}

          {/* Request Notes */}
          <div className="space-y-2">
            <p className="text-xs sm:text-sm text-slate-700 leading-relaxed font-normal break-words [overflow-wrap:anywhere] min-w-0 max-w-full">
              {currentOrder.requestNote}
            </p>
            <p className="text-xs text-slate-400 font-normal">
              {currentOrder.measurementNote || 'No measurements shared with this order.'}
            </p>
          </div>

          {/* Price Breakdown */}
          <div className="pt-2">
            <h3 className="text-xs sm:text-sm font-bold text-slate-900 mb-3">
              Price breakdown
            </h3>

            {/* Table */}
            <div className="space-y-2.5">
              {/* Header row */}
              <div className="grid grid-cols-12 text-xs text-slate-400 pb-1 border-b border-slate-100">
                <span className="col-span-8">Service</span>
                <span className="col-span-2 text-center">Qty</span>
                <span className="col-span-2 text-right">Amount</span>
              </div>

              {/* Line item row */}
              <div className="grid grid-cols-12 text-xs text-slate-700 py-1.5 items-center">
                <span className="col-span-8 font-normal break-words [overflow-wrap:anywhere] min-w-0">{currentOrder.service}</span>
                <span className="col-span-2 text-center font-normal">{currentOrder.qty || 1}</span>
                <span className="col-span-2 text-right font-normal">{currentOrder.amount}</span>
              </div>

              {/* Total row */}
              <div className="grid grid-cols-12 text-xs font-bold text-slate-900 pt-3 border-t border-slate-100 items-center">
                <span className="col-span-8">Total</span>
                <span className="col-span-2 text-center"></span>
                <span className="col-span-2 text-right">{currentOrder.total}</span>
              </div>
            </div>
          </div>

          {/* Back Action button */}
          {onBackToOrder && (
            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={onBackToOrder}
                className="w-full py-2.5 bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold rounded-xl transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back to order</span>
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

