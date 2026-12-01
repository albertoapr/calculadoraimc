import type { QualificationStatus } from '../types/domain'
export function qualificationLabel(status?: QualificationStatus) {
  switch (status) {
    case 'APPROVED': return 'Habilitado para contratação'
    case 'INTERN': return 'Estagiário — sem contratação autônoma'
    case 'PENDING_PHONE': return 'WhatsApp pendente'
    case 'REJECTED': return 'CREF não aprovado'
    case 'INACTIVE': return 'Cadastro inativo'
    default: return 'Aguardando análise do CREF'
  }
}
