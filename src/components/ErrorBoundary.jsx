import React from 'react';

/**
 * ErrorBoundary
 * Catches rendering and WebGL initialization errors in child components
 * and renders a graceful fallback UI without crashing the entire page.
 */
export default class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.'
    };
  }

  componentDidCatch(error, info) {
    console.error(`[ErrorBoundary${this.props.label ? ` - ${this.props.label}` : ''}]:`, error, info);
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          style={{
            padding: '20px',
            borderRadius: '12px',
            backgroundColor: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#991b1b',
            textAlign: 'center',
            margin: '12px 0'
          }}
        >
          <strong style={{ display: 'block', marginBottom: '6px' }}>
            {this.props.fallbackTitle || 'Component unavailable'}
          </strong>
          <p style={{ fontSize: '0.875rem', marginBottom: '12px', color: '#7f1d1d' }}>
            {this.props.fallbackMessage || 'A display module encountered an error. You can retry or continue using the rest of the application.'}
          </p>
          <button
            type="button"
            onClick={this.handleRetry}
            style={{
              padding: '6px 14px',
              borderRadius: '8px',
              border: '1px solid #dc2626',
              backgroundColor: '#dc2626',
              color: '#ffffff',
              fontWeight: 600,
              fontSize: '0.8rem',
              cursor: 'pointer'
            }}
          >
            Retry
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
