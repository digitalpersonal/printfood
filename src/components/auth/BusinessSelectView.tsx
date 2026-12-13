import React, { useState } from 'react';
import { Business } from '../../types';
import { supabaseService } from '../../services/supabaseService';
import { MasterAdminPanel } from '../admin/MasterAdminPanel';

interface BusinessSelectViewProps {
  businesses: Business[];
  onSelectBusiness: (business: Business) => void;
  onCreatedBusiness?: (business: Business) => void;
  onLogout?: () => void;
}

export const BusinessSelectView: React.FC<BusinessSelectViewProps> = ({
  businesses,
  onSelectBusiness,
  onLogout,
}) => {
  const [list, setList] = useState<Business[]>(businesses);
  const currentUser = supabaseService.getCurrentSessionUser() || {
    email: '',
    name: 'Administrador Geral',
    role: 'admin_geral' as const,
  };

  return (
    <MasterAdminPanel
      businesses={list}
      currentUser={currentUser}
      onBusinessesChange={setList}
      onSelectBusiness={onSelectBusiness}
      onLogout={onLogout || (() => supabaseService.logout())}
    />
  );
};
