export const secretMask = '********'
export const secretFields = ['apiKey'] as const
export type SecretField = (typeof secretFields)[number]
export const secretKinds = ['aiModel', 'marketData'] as const
export type SecretKind = (typeof secretKinds)[number]
