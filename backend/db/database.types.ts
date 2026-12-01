// Gerado por `npm run gen:types` a partir do banco. NÃO editar à mão.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      admins: {
        Row: {
          created_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      atleta: {
        Row: {
          contrato_formal_entidade: boolean | null
          fk_pessoa_id_pessoa: string
          id_atleta: number
          modalidade_principal: string | null
          paratleta: boolean | null
          recebe_bolsa_atleta: boolean | null
        }
        ComputedFields: never
        Insert: {
          contrato_formal_entidade?: boolean | null
          fk_pessoa_id_pessoa: string
          id_atleta?: never
          modalidade_principal?: string | null
          paratleta?: boolean | null
          recebe_bolsa_atleta?: boolean | null
        }
        Update: {
          contrato_formal_entidade?: boolean | null
          fk_pessoa_id_pessoa?: string
          id_atleta?: never
          modalidade_principal?: string | null
          paratleta?: boolean | null
          recebe_bolsa_atleta?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_atleta_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: true
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      auxilio: {
        Row: {
          alimentacao: boolean | null
          data_requerimento: string | null
          declaracao_em: string | null
          deferido_em: string | null
          devolucao_confirmada_em: string | null
          devolucao_valor: number | null
          enviado_em: string | null
          fk_competicao_id_competicao: number | null
          fk_dados_bancarios_id_dadobancario: number | null
          fk_pessoa_id_pessoa: string
          hospedagem: boolean | null
          id_auxilio: number
          idade_no_envio: number | null
          justificativa: string | null
          km_distancia: number | null
          liberado_em: string | null
          motivo: string | null
          motivo_descricao: string | null
          quant_diaria: number | null
          relevancia: string | null
          status_auxilio: string
          taxa_inscricao: boolean | null
          termos_aceitos_em: string | null
          transporte: boolean | null
          valor_auxilio: number | null
        }
        ComputedFields: never
        Insert: {
          alimentacao?: boolean | null
          data_requerimento?: string | null
          declaracao_em?: string | null
          deferido_em?: string | null
          devolucao_confirmada_em?: string | null
          devolucao_valor?: number | null
          enviado_em?: string | null
          fk_competicao_id_competicao?: number | null
          fk_dados_bancarios_id_dadobancario?: number | null
          fk_pessoa_id_pessoa: string
          hospedagem?: boolean | null
          id_auxilio?: never
          idade_no_envio?: number | null
          justificativa?: string | null
          km_distancia?: number | null
          liberado_em?: string | null
          motivo?: string | null
          motivo_descricao?: string | null
          quant_diaria?: number | null
          relevancia?: string | null
          status_auxilio?: string
          taxa_inscricao?: boolean | null
          termos_aceitos_em?: string | null
          transporte?: boolean | null
          valor_auxilio?: number | null
        }
        Update: {
          alimentacao?: boolean | null
          data_requerimento?: string | null
          declaracao_em?: string | null
          deferido_em?: string | null
          devolucao_confirmada_em?: string | null
          devolucao_valor?: number | null
          enviado_em?: string | null
          fk_competicao_id_competicao?: number | null
          fk_dados_bancarios_id_dadobancario?: number | null
          fk_pessoa_id_pessoa?: string
          hospedagem?: boolean | null
          id_auxilio?: never
          idade_no_envio?: number | null
          justificativa?: string | null
          km_distancia?: number | null
          liberado_em?: string | null
          motivo?: string | null
          motivo_descricao?: string | null
          quant_diaria?: number | null
          relevancia?: string | null
          status_auxilio?: string
          taxa_inscricao?: boolean | null
          termos_aceitos_em?: string | null
          transporte?: boolean | null
          valor_auxilio?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_auxilio_competicao"
            columns: ["fk_competicao_id_competicao"]
            isOneToOne: false
            referencedRelation: "competicao"
            referencedColumns: ["id_competicao"]
          },
          {
            foreignKeyName: "fk_auxilio_dados_bancarios"
            columns: [
              "fk_dados_bancarios_id_dadobancario",
              "fk_pessoa_id_pessoa",
            ]
            isOneToOne: false
            referencedRelation: "dados_bancarios"
            referencedColumns: ["id_dadobancario", "fk_pessoa_id_pessoa"]
          },
          {
            foreignKeyName: "fk_auxilio_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      ciclo_verba: {
        Row: {
          ano: number
          atualizado_em: string
          teto: number | null
          verba_total: number
        }
        ComputedFields: never
        Insert: {
          ano: number
          atualizado_em?: string
          teto?: never
          verba_total: number
        }
        Update: {
          ano?: number
          atualizado_em?: string
          teto?: never
          verba_total?: number
        }
        Relationships: []
      }
      competicao: {
        Row: {
          categoria: string | null
          cidade_uf: string | null
          comprovacao: string | null
          data: string | null
          data_termino: string | null
          fk_atleta_id_atleta: number | null
          fk_auxilio_id_auxilio: number | null
          fk_equipe_id_equipe: number | null
          id_competicao: number
          local: string | null
          modalidade: string | null
          nivel_comppassada: string | null
          nome_evento: string
          realizacao: string | null
          resultado_comppassada: string | null
        }
        ComputedFields: never
        Insert: {
          categoria?: string | null
          cidade_uf?: string | null
          comprovacao?: string | null
          data?: string | null
          data_termino?: string | null
          fk_atleta_id_atleta?: number | null
          fk_auxilio_id_auxilio?: number | null
          fk_equipe_id_equipe?: number | null
          id_competicao?: never
          local?: string | null
          modalidade?: string | null
          nivel_comppassada?: string | null
          nome_evento: string
          realizacao?: string | null
          resultado_comppassada?: string | null
        }
        Update: {
          categoria?: string | null
          cidade_uf?: string | null
          comprovacao?: string | null
          data?: string | null
          data_termino?: string | null
          fk_atleta_id_atleta?: number | null
          fk_auxilio_id_auxilio?: number | null
          fk_equipe_id_equipe?: number | null
          id_competicao?: never
          local?: string | null
          modalidade?: string | null
          nivel_comppassada?: string | null
          nome_evento?: string
          realizacao?: string | null
          resultado_comppassada?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_competicao_atleta"
            columns: ["fk_atleta_id_atleta"]
            isOneToOne: false
            referencedRelation: "atleta"
            referencedColumns: ["id_atleta"]
          },
          {
            foreignKeyName: "fk_competicao_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: false
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
          {
            foreignKeyName: "fk_competicao_equipe"
            columns: ["fk_equipe_id_equipe"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id_equipe"]
          },
        ]
      }
      comprovante: {
        Row: {
          cnpj_emissor: string | null
          comprovante_foto: string | null
          data_emissao: string | null
          descricao: string | null
          emitida_em_nome_de: string | null
          fk_auxilio_id_auxilio: number
          fk_documento_id_documento: number | null
          fk_prestacao_de_contas_id_prestdecontas: number | null
          id_comprovante: number
          motivo_recusa: string | null
          status_comprovante: string
          tipo_despesa: string | null
          valor: number | null
        }
        ComputedFields: never
        Insert: {
          cnpj_emissor?: string | null
          comprovante_foto?: string | null
          data_emissao?: string | null
          descricao?: string | null
          emitida_em_nome_de?: string | null
          fk_auxilio_id_auxilio: number
          fk_documento_id_documento?: number | null
          fk_prestacao_de_contas_id_prestdecontas?: number | null
          id_comprovante?: never
          motivo_recusa?: string | null
          status_comprovante?: string
          tipo_despesa?: string | null
          valor?: number | null
        }
        Update: {
          cnpj_emissor?: string | null
          comprovante_foto?: string | null
          data_emissao?: string | null
          descricao?: string | null
          emitida_em_nome_de?: string | null
          fk_auxilio_id_auxilio?: number
          fk_documento_id_documento?: number | null
          fk_prestacao_de_contas_id_prestdecontas?: number | null
          id_comprovante?: never
          motivo_recusa?: string | null
          status_comprovante?: string
          tipo_despesa?: string | null
          valor?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_comprovante_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: false
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
          {
            foreignKeyName: "fk_comprovante_documento"
            columns: ["fk_documento_id_documento"]
            isOneToOne: false
            referencedRelation: "documento"
            referencedColumns: ["id_documento"]
          },
          {
            foreignKeyName: "fk_comprovante_prestacao"
            columns: [
              "fk_prestacao_de_contas_id_prestdecontas",
              "fk_auxilio_id_auxilio",
            ]
            isOneToOne: false
            referencedRelation: "prestacao_contas"
            referencedColumns: ["id_prestacao_conta", "fk_auxilio_id_auxilio"]
          },
        ]
      }
      configuracao: {
        Row: {
          atualizado_em: string
          bloqueio_por_prestacao: boolean
          faixas_km: NonNullable<Json>
          id: boolean
          mensagem_fechado: string | null
          solicitacoes_fechadas: boolean
          valor_maximo_atleta: number | null
        }
        ComputedFields: never
        Insert: {
          atualizado_em?: string
          bloqueio_por_prestacao?: boolean
          faixas_km?: NonNullable<Json>
          id?: boolean
          mensagem_fechado?: string | null
          solicitacoes_fechadas?: boolean
          valor_maximo_atleta?: number | null
        }
        Update: {
          atualizado_em?: string
          bloqueio_por_prestacao?: boolean
          faixas_km?: NonNullable<Json>
          id?: boolean
          mensagem_fechado?: string | null
          solicitacoes_fechadas?: boolean
          valor_maximo_atleta?: number | null
        }
        Relationships: []
      }
      dados_bancarios: {
        Row: {
          agencia: string
          banco: string
          conta: string
          fk_pessoa_id_pessoa: string
          fk_titular_id_pessoa: string
          id_dadobancario: number
          tipo_conta: string | null
        }
        ComputedFields: never
        Insert: {
          agencia: string
          banco: string
          conta: string
          fk_pessoa_id_pessoa: string
          fk_titular_id_pessoa: string
          id_dadobancario?: never
          tipo_conta?: string | null
        }
        Update: {
          agencia?: string
          banco?: string
          conta?: string
          fk_pessoa_id_pessoa?: string
          fk_titular_id_pessoa?: string
          id_dadobancario?: never
          tipo_conta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_dados_bancarios_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
          {
            foreignKeyName: "fk_dados_bancarios_titular"
            columns: ["fk_titular_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      dependente: {
        Row: {
          fk_pessoa_id_pessoa: string
          fk_responsavel_id_usuario: string
          id_dependente: number
          vinculo: string
        }
        ComputedFields: never
        Insert: {
          fk_pessoa_id_pessoa: string
          fk_responsavel_id_usuario: string
          id_dependente?: never
          vinculo: string
        }
        Update: {
          fk_pessoa_id_pessoa?: string
          fk_responsavel_id_usuario?: string
          id_dependente?: never
          vinculo?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_dependente_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: true
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
          {
            foreignKeyName: "fk_dependente_responsavel"
            columns: ["fk_responsavel_id_usuario"]
            isOneToOne: false
            referencedRelation: "usuario"
            referencedColumns: ["id_usuario"]
          },
        ]
      }
      documento: {
        Row: {
          caminho: string
          categoria: string
          enviado_em: string
          fk_auxilio_id_auxilio: number | null
          fk_competicao_id_competicao: number | null
          fk_pessoa_id_pessoa: string
          id_documento: number
        }
        ComputedFields: never
        Insert: {
          caminho: string
          categoria: string
          enviado_em?: string
          fk_auxilio_id_auxilio?: number | null
          fk_competicao_id_competicao?: number | null
          fk_pessoa_id_pessoa: string
          id_documento?: never
        }
        Update: {
          caminho?: string
          categoria?: string
          enviado_em?: string
          fk_auxilio_id_auxilio?: number | null
          fk_competicao_id_competicao?: number | null
          fk_pessoa_id_pessoa?: string
          id_documento?: never
        }
        Relationships: [
          {
            foreignKeyName: "fk_documento_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: false
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
          {
            foreignKeyName: "fk_documento_competicao"
            columns: ["fk_competicao_id_competicao"]
            isOneToOne: false
            referencedRelation: "competicao"
            referencedColumns: ["id_competicao"]
          },
          {
            foreignKeyName: "fk_documento_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      endereco: {
        Row: {
          ativo: boolean | null
          bairro: string
          cep: string
          cidade: string
          complemento: string | null
          estado_uf: string
          fk_entidade_desportiva_id_entidade_desportiva: number | null
          fk_equipe_id_equipe: number | null
          fk_pessoa_id_pessoa: string | null
          id_endereco: number
          numero: string
          rua: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean | null
          bairro: string
          cep: string
          cidade: string
          complemento?: string | null
          estado_uf: string
          fk_entidade_desportiva_id_entidade_desportiva?: number | null
          fk_equipe_id_equipe?: number | null
          fk_pessoa_id_pessoa?: string | null
          id_endereco?: never
          numero: string
          rua: string
        }
        Update: {
          ativo?: boolean | null
          bairro?: string
          cep?: string
          cidade?: string
          complemento?: string | null
          estado_uf?: string
          fk_entidade_desportiva_id_entidade_desportiva?: number | null
          fk_equipe_id_equipe?: number | null
          fk_pessoa_id_pessoa?: string | null
          id_endereco?: never
          numero?: string
          rua?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_endereco_entidade"
            columns: ["fk_entidade_desportiva_id_entidade_desportiva"]
            isOneToOne: false
            referencedRelation: "entidade_desportiva"
            referencedColumns: ["id_entdesportiva"]
          },
          {
            foreignKeyName: "fk_endereco_equipe"
            columns: ["fk_equipe_id_equipe"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id_equipe"]
          },
          {
            foreignKeyName: "fk_endereco_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      entidade_desportiva: {
        Row: {
          cnpj: string | null
          email: string | null
          fk_atleta_id_atleta: number | null
          id_entdesportiva: number
          nome: string
          numero_atleta: string | null
        }
        ComputedFields: never
        Insert: {
          cnpj?: string | null
          email?: string | null
          fk_atleta_id_atleta?: number | null
          id_entdesportiva?: never
          nome: string
          numero_atleta?: string | null
        }
        Update: {
          cnpj?: string | null
          email?: string | null
          fk_atleta_id_atleta?: number | null
          id_entdesportiva?: never
          nome?: string
          numero_atleta?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_entidade_atleta"
            columns: ["fk_atleta_id_atleta"]
            isOneToOne: false
            referencedRelation: "atleta"
            referencedColumns: ["id_atleta"]
          },
        ]
      }
      equipe: {
        Row: {
          criado_por: string | null
          email: string | null
          id_equipe: number
          nome_equipe: string
          razao_social: string | null
          telefone: string | null
          termo_compromisso: string | null
        }
        ComputedFields: never
        Insert: {
          criado_por?: string | null
          email?: string | null
          id_equipe?: never
          nome_equipe: string
          razao_social?: string | null
          telefone?: string | null
          termo_compromisso?: string | null
        }
        Update: {
          criado_por?: string | null
          email?: string | null
          id_equipe?: never
          nome_equipe?: string
          razao_social?: string | null
          telefone?: string | null
          termo_compromisso?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "equipe_criado_por_fkey"
            columns: ["criado_por"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      equipe_pessoa: {
        Row: {
          fk_equipe_id_equipe: number
          fk_pessoa_id_pessoa: string
          id_equipe_pessoa: number
          lider: boolean | null
        }
        ComputedFields: never
        Insert: {
          fk_equipe_id_equipe: number
          fk_pessoa_id_pessoa: string
          id_equipe_pessoa?: never
          lider?: boolean | null
        }
        Update: {
          fk_equipe_id_equipe?: number
          fk_pessoa_id_pessoa?: string
          id_equipe_pessoa?: never
          lider?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_equipe_pessoa_equipe"
            columns: ["fk_equipe_id_equipe"]
            isOneToOne: false
            referencedRelation: "equipe"
            referencedColumns: ["id_equipe"]
          },
          {
            foreignKeyName: "fk_equipe_pessoa_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      escolaridade: {
        Row: {
          descricao: string
          id_escolaridade: number
        }
        ComputedFields: never
        Insert: {
          descricao: string
          id_escolaridade?: never
        }
        Update: {
          descricao?: string
          id_escolaridade?: never
        }
        Relationships: []
      }
      evento: {
        Row: {
          autor: string | null
          fk_auxilio_id_auxilio: number
          id_evento: number
          ocorrido_em: string
          origem: string
          situacao: string
        }
        ComputedFields: never
        Insert: {
          autor?: string | null
          fk_auxilio_id_auxilio: number
          id_evento?: never
          ocorrido_em?: string
          origem: string
          situacao: string
        }
        Update: {
          autor?: string | null
          fk_auxilio_id_auxilio?: number
          id_evento?: never
          ocorrido_em?: string
          origem?: string
          situacao?: string
        }
        Relationships: [
          {
            foreignKeyName: "fk_evento_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: false
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
        ]
      }
      feriado: {
        Row: {
          descricao: string
          dia: string
        }
        ComputedFields: never
        Insert: {
          descricao: string
          dia: string
        }
        Update: {
          descricao?: string
          dia?: string
        }
        Relationships: []
      }
      lei: {
        Row: {
          arquivo_caminho: string
          criado_em: string
          descricao: string | null
          id_lei: number
          numero: string | null
          titulo: string
        }
        ComputedFields: never
        Insert: {
          arquivo_caminho: string
          criado_em?: string
          descricao?: string | null
          id_lei?: never
          numero?: string | null
          titulo: string
        }
        Update: {
          arquivo_caminho?: string
          criado_em?: string
          descricao?: string | null
          id_lei?: never
          numero?: string | null
          titulo?: string
        }
        Relationships: []
      }
      nacionalidade: {
        Row: {
          id_nacionalidade: number
          nacionalidade: string
        }
        ComputedFields: never
        Insert: {
          id_nacionalidade?: never
          nacionalidade: string
        }
        Update: {
          id_nacionalidade?: never
          nacionalidade?: string
        }
        Relationships: []
      }
      pendencia: {
        Row: {
          comentario: string
          criada_em: string
          fk_auxilio_id_auxilio: number
          id_pendencia: number
          item: string
          prazo: string | null
          resolvida_em: string | null
        }
        ComputedFields: never
        Insert: {
          comentario: string
          criada_em?: string
          fk_auxilio_id_auxilio: number
          id_pendencia?: never
          item: string
          prazo?: string | null
          resolvida_em?: string | null
        }
        Update: {
          comentario?: string
          criada_em?: string
          fk_auxilio_id_auxilio?: number
          id_pendencia?: never
          item?: string
          prazo?: string | null
          resolvida_em?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_pendencia_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: false
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
        ]
      }
      pessoa: {
        Row: {
          cpf: string
          data_nascimento: string
          estado_civil: string | null
          filiacao_mae: string | null
          filiacao_pai: string | null
          fk_escolaridade_id_escolaridade: number | null
          fk_nacionalidade_id_nacionalidade: number | null
          genero: string | null
          id_pessoa: string
          nome: string
          orgao_expedidor: string | null
          rg: string | null
          rg_uf: string | null
          tempo_residencia: string | null
          termos_aceitos_em: string | null
          vinculo_empregaticio: boolean | null
        }
        ComputedFields: never
        Insert: {
          cpf: string
          data_nascimento: string
          estado_civil?: string | null
          filiacao_mae?: string | null
          filiacao_pai?: string | null
          fk_escolaridade_id_escolaridade?: number | null
          fk_nacionalidade_id_nacionalidade?: number | null
          genero?: string | null
          id_pessoa?: string
          nome: string
          orgao_expedidor?: string | null
          rg?: string | null
          rg_uf?: string | null
          tempo_residencia?: string | null
          termos_aceitos_em?: string | null
          vinculo_empregaticio?: boolean | null
        }
        Update: {
          cpf?: string
          data_nascimento?: string
          estado_civil?: string | null
          filiacao_mae?: string | null
          filiacao_pai?: string | null
          fk_escolaridade_id_escolaridade?: number | null
          fk_nacionalidade_id_nacionalidade?: number | null
          genero?: string | null
          id_pessoa?: string
          nome?: string
          orgao_expedidor?: string | null
          rg?: string | null
          rg_uf?: string | null
          tempo_residencia?: string | null
          termos_aceitos_em?: string | null
          vinculo_empregaticio?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_pessoa_escolaridade"
            columns: ["fk_escolaridade_id_escolaridade"]
            isOneToOne: false
            referencedRelation: "escolaridade"
            referencedColumns: ["id_escolaridade"]
          },
          {
            foreignKeyName: "fk_pessoa_nacionalidade"
            columns: ["fk_nacionalidade_id_nacionalidade"]
            isOneToOne: false
            referencedRelation: "nacionalidade"
            referencedColumns: ["id_nacionalidade"]
          },
        ]
      }
      prestacao_contas: {
        Row: {
          colocacao: string | null
          data_entrega: string | null
          data_limite: string | null
          fk_auxilio_id_auxilio: number
          id_prestacao_conta: number
          relatorio_resultado: string | null
          status_prestacao_contas: string
          valor_total_gasto: number | null
        }
        ComputedFields: never
        Insert: {
          colocacao?: string | null
          data_entrega?: string | null
          data_limite?: string | null
          fk_auxilio_id_auxilio: number
          id_prestacao_conta?: never
          relatorio_resultado?: string | null
          status_prestacao_contas?: string
          valor_total_gasto?: number | null
        }
        Update: {
          colocacao?: string | null
          data_entrega?: string | null
          data_limite?: string | null
          fk_auxilio_id_auxilio?: number
          id_prestacao_conta?: never
          relatorio_resultado?: string | null
          status_prestacao_contas?: string
          valor_total_gasto?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_prestacao_auxilio"
            columns: ["fk_auxilio_id_auxilio"]
            isOneToOne: true
            referencedRelation: "auxilio"
            referencedColumns: ["id_auxilio"]
          },
        ]
      }
      telefones: {
        Row: {
          fk_pessoa_id_pessoa: string
          id_telefone: number
          telefone_celular: string | null
          telefone_fixo: string | null
        }
        ComputedFields: never
        Insert: {
          fk_pessoa_id_pessoa: string
          id_telefone?: never
          telefone_celular?: string | null
          telefone_fixo?: string | null
        }
        Update: {
          fk_pessoa_id_pessoa?: string
          id_telefone?: never
          telefone_celular?: string | null
          telefone_fixo?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fk_telefones_pessoa"
            columns: ["fk_pessoa_id_pessoa"]
            isOneToOne: false
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
      usuario: {
        Row: {
          created_at: string
          email: string
          id_usuario: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email: string
          id_usuario: string
        }
        Update: {
          created_at?: string
          email?: string
          id_usuario?: string
        }
        Relationships: [
          {
            foreignKeyName: "usuario_pessoa_fkey"
            columns: ["id_usuario"]
            isOneToOne: true
            referencedRelation: "pessoa"
            referencedColumns: ["id_pessoa"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      cadastrar_dependente: {
        Args: {
          p_cpf: string
          p_data_nascimento: string
          p_genero: string
          p_nome: string
          p_rg?: string
          p_vinculo: string
        }
        Returns: string
      }
      completar_cadastro: { Args: Record<PropertyKey, never>; Returns: string }
      custom_access_token_hook: { Args: { event: Json }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
