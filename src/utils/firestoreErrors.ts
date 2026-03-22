import { auth } from '../firebase';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  userMessage: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

const ERROR_MESSAGES: Record<string, string> = {
  'permission-denied': "Vous n'avez pas les permissions nécessaires pour effectuer cette action. Veuillez contacter un administrateur si vous pensez qu'il s'agit d'une erreur.",
  'unauthenticated': "Votre session a expiré ou vous n'êtes pas connecté. Veuillez vous reconnecter.",
  'not-found': "La ressource demandée est introuvable ou a été supprimée.",
  'already-exists': "Cette ressource existe déjà dans la base de données.",
  'resource-exhausted': "Le quota de la base de données a été dépassé. Veuillez réessayer plus tard.",
  'unavailable': "Le service est temporairement indisponible. Veuillez vérifier votre connexion internet.",
  'deadline-exceeded': "L'opération a pris trop de temps. Veuillez vérifier votre connexion et réessayer.",
  'failed-precondition': "L'opération a échoué car le système n'est pas dans l'état requis (ex: index manquant).",
  'aborted': "L'opération a été annulée par le système.",
  'out-of-range': "L'opération a tenté de sortir de la plage valide.",
  'unimplemented': "Cette opération n'est pas encore implémentée.",
  'internal': "Une erreur interne est survenue dans Firestore.",
  'data-loss': "Des données ont été perdues ou corrompues.",
};

export function handleFirestoreError(error: any, operationType: OperationType, path: string | null) {
  const errorCode = error?.code || '';
  const errorMessage = error instanceof Error ? error.message : String(error);
  
  let userMessage = "Une erreur inattendue est survenue lors de l'accès à la base de données.";
  
  if (errorCode && ERROR_MESSAGES[errorCode]) {
    userMessage = ERROR_MESSAGES[errorCode];
  } else if (errorMessage.toLowerCase().includes('permission') || errorMessage.toLowerCase().includes('insufficient')) {
    userMessage = ERROR_MESSAGES['permission-denied'];
  } else if (errorMessage.toLowerCase().includes('offline')) {
    userMessage = "Vous semblez être hors ligne. Veuillez vérifier votre connexion internet.";
  } else if (errorMessage.toLowerCase().includes('quota')) {
    userMessage = ERROR_MESSAGES['resource-exhausted'];
  }

  const errInfo: FirestoreErrorInfo = {
    error: errorMessage,
    userMessage,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  };

  console.error('Firestore Error:', JSON.stringify(errInfo, null, 2));
  
  // We throw the JSON string as required by the system instructions
  throw new Error(JSON.stringify(errInfo));
}
