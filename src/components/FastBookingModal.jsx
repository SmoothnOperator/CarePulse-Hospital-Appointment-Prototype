import React, { useState } from 'react';
import { translations } from '../utils/translations.js';

/**
 * FastBookingModal
 * Minimal 2-field form requiring only Name & Phone.
 * Directly removes form fatigue to solve the patient's primary difficulty.
 */
export default function FastBookingModal({ doctor, slot, onClose, onBookingSuccess, t = translations.en }) {
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [symptomReason, setSymptomReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!doctor || !slot) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmedName = patientName.trim();
    const trimmedPhone = patientPhone.trim();

    if (!trimmedName) {
      setError('Please enter the patient full name.');
      return;
    }

    if (!/^\d{10}$/.test(trimmedPhone)) {
      setError('Please enter a valid 10-digit mobile number (digits only, e.g. 9876543210).');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const res = await fetch('/api/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doctorId: doctor.id,
          slotTime: slot.time,
          patientName: trimmedName,
          patientPhone: trimmedPhone,
          age: patientAge,
          reason: symptomReason
        })
      });

      const json = await res.json().catch(() => null);

      if (!res.ok) {
        setError(json?.error || `Booking failed with status ${res.status}. Please try again.`);
        return;
      }

      if (!json?.success || !json?.data) {
        setError('Unexpected response from booking server. Please try again.');
        return;
      }

      onBookingSuccess(json.data);
    } catch (err) {
      setError(err?.message ? `Network error: ${err.message}` : 'Unable to reach booking server. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="modal-overlay is-active" role="dialog" aria-modal="true">
      <div className="modal-window">
        <button className="modal-close-btn" onClick={onClose} aria-label="Close dialog">&times;</button>

        <div className="modal-header">
          <div className="modal-pill">{t.confirmOpdBooking || 'Confirm OPD Booking'}</div>
          <h3 className="modal-title">{t.lockSlotTitle || 'Lock Your Appointment Slot'}</h3>
          <p className="modal-subtitle">{t.noPrepayNote || 'No pre-payment required. Pay at hospital desk after consultation.'}</p>
        </div>

        {/* Appointment summary */}
        <div className="booking-summary-box">
          <div className="summary-doctor-row">
            <div className="summary-doc-name">{doctor.name}</div>
            <div className="summary-cabin">{doctor.cabin}</div>
          </div>
          <div className="summary-time-badge">
            📅 Today • {slot.time}
          </div>
        </div>

        {error && (
          <div
            className="form-error-banner"
            role="alert"
            style={{
              backgroundColor: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              padding: '10px 14px',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              marginBottom: '12px'
            }}
          >
            {error}
          </div>
        )}

        <form className="fast-booking-form" onSubmit={handleSubmit} noValidate>
          <div className="form-group">
            <label htmlFor="modalPatientName">
              {t.patientName || 'Patient Full Name'} <span className="required">*</span>
            </label>
            <input
              id="modalPatientName"
              type="text"
              maxLength={100}
              placeholder="e.g. Rahul Verma"
              value={patientName}
              onChange={(e) => setPatientName(e.target.value)}
              required
              autoFocus
            />
          </div>

          <div className="form-row">
            <div className="form-group flex-2">
              <label htmlFor="modalPatientPhone">
                {t.mobileNumber || 'Mobile Number (for SMS & Token)'} <span className="required">*</span>
              </label>
              <input
                id="modalPatientPhone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="e.g. 9876543210"
                value={patientPhone}
                onChange={(e) => setPatientPhone(e.target.value)}
                required
              />
            </div>
            <div className="form-group flex-1">
              <label htmlFor="modalPatientAge">{t.age || 'Age'}</label>
              <input
                id="modalPatientAge"
                type="number"
                placeholder="32"
                min="1"
                max="120"
                value={patientAge}
                onChange={(e) => setPatientAge(e.target.value)}
              />
            </div>
          </div>

          <div className="form-group">
            <label htmlFor="modalReason">{t.reason || 'Primary Symptom / Reason (Optional)'}</label>
            <input
              id="modalReason"
              type="text"
              maxLength={500}
              placeholder="e.g. Chest tightness or pain on exertion"
              value={symptomReason}
              onChange={(e) => setSymptomReason(e.target.value)}
            />
          </div>

          <div className="trust-notice">
            <div className="trust-icon">🛡️</div>
            <div className="trust-text">
              <strong>Zero Cancellation Fee:</strong> {t.zeroFeeNote || 'You will immediately receive a digital token and SMS alert.'} Present your token directly at {doctor.cabin}.
            </div>
          </div>

          <button
            type="submit"
            className="btn-submit-booking"
            disabled={isSubmitting}
          >
            <span>{isSubmitting ? 'Securing Slot...' : (t.confirmAndGenerate || 'Confirm & Generate 3D Token')}</span>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
              <polyline points="20 6 9 17 4 12"></polyline>
            </svg>
          </button>
        </form>
      </div>
    </div>
  );
}
