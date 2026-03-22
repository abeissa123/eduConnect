import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import { FirestoreErrorInfo } from '../utils/firestoreErrors';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: FirestoreErrorInfo | null;
}

class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    let errorInfo: FirestoreErrorInfo | null = null;
    try {
      // Try to parse the error message if it's a JSON string from Firestore
      errorInfo = JSON.parse(error.message);
    } catch (e) {
      // Not a JSON string, ignore
    }

    return { hasError: true, error, errorInfo };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error:', error, errorInfo);
  }

  private handleReset = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.reload();
  };

  private handleGoHome = () => {
    this.setState({ hasError: false, error: null, errorInfo: null });
    window.location.href = '/';
  };

  public render() {
    if (this.state.hasError) {
      const userMessage = this.state.errorInfo?.userMessage || "Une erreur inattendue est survenue dans l'application.";
      const isPermissionError = this.state.errorInfo?.userMessage?.includes('permissions') || this.state.error?.message.includes('permission');

      return (
        <div className="min-h-screen bg-gray-50 flex items-center justify-center p-6 font-sans">
          <div className="max-w-md w-full bg-white rounded-3xl shadow-2xl border border-black/5 p-8 text-center">
            <div className={`w-20 h-20 rounded-full mx-auto mb-6 flex items-center justify-center ${isPermissionError ? 'bg-amber-100 text-amber-600' : 'bg-red-100 text-red-600'}`}>
              <AlertTriangle size={40} />
            </div>
            
            <h1 className="text-2xl font-bold text-gray-900 mb-4">Oups ! Quelque chose s'est mal passé</h1>
            
            <div className="bg-gray-50 rounded-2xl p-4 mb-8 text-left border border-black/5">
              <p className="text-sm font-medium text-gray-700 leading-relaxed">
                {userMessage}
              </p>
              {this.state.errorInfo?.path && (
                <p className="text-[10px] text-gray-400 mt-2 font-mono">
                  Path: {this.state.errorInfo.path}
                </p>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <button
                onClick={this.handleReset}
                className="w-full flex items-center justify-center gap-2 py-3 bg-indigo-600 text-white rounded-2xl font-bold hover:bg-indigo-700 transition-all shadow-lg shadow-indigo-100"
              >
                <RefreshCw size={18} />
                Réessayer
              </button>
              <button
                onClick={this.handleGoHome}
                className="w-full flex items-center justify-center gap-2 py-3 bg-gray-100 text-gray-700 rounded-2xl font-bold hover:bg-gray-200 transition-all"
              >
                <Home size={18} />
                Retour à l'accueil
              </button>
            </div>

            <p className="mt-8 text-[10px] text-gray-400">
              Si le problème persiste, veuillez contacter le support technique.
            </p>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
