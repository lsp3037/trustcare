'use client';

import React from 'react';
import { CheckCircle2, AlertTriangle, User } from 'lucide-react';
import { Card, CardTitle } from '@/components/ui';
import { useOrderForm } from '@/components/hooks/useOrderForm';
import { ClientSection } from '@/components/new-order/ClientSection';
import { EquipmentSection } from '@/components/new-order/EquipmentSection';
import { ProblemSection } from '@/components/new-order/ProblemSection';
import { ItemsSection } from '@/components/new-order/ItemsSection';
import { FinancialSection } from '@/components/new-order/FinancialSection';
import { EquipmentModal } from '@/components/new-order/EquipmentModal';
import { ClientModal } from '@/components/new-order/ClientModal';
import { ProductModal } from '@/components/new-order/ProductModal';

interface NewOrderFormProps {
  clients: any[];
  onSuccess?: () => void;
}

export default function NewOrderForm({ clients, onSuccess }: NewOrderFormProps) {
  const orderForm = useOrderForm({ clients, onSuccess });

  return (
    <>
      <form onSubmit={orderForm.handleSubmit} className="space-y-6">
        {orderForm.success && (
          <div role="status" className="p-4 bg-success/10 border border-success/25 text-success flex items-center gap-2.5 rounded-xl">
            <CheckCircle2 className="w-5 h-5 shrink-0" aria-hidden />
            <p className="text-small font-semibold">Ordem de Serviço aberta com sucesso!</p>
          </div>
        )}

        {orderForm.errorMsg && (
          <div role="alert" className="p-4 bg-danger/10 border border-danger/25 text-danger flex items-center gap-2.5 rounded-xl">
            <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden />
            <p className="text-small font-semibold">{orderForm.errorMsg}</p>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          <Card padding="md" className="space-y-4">
            <CardTitle className="flex items-center gap-2 border-b border-border pb-2">
              <User className="w-4 h-4 text-brand" aria-hidden /> Informações do Atendimento
            </CardTitle>

            <ClientSection
              clientId={orderForm.clientId}
              setClientId={orderForm.setClientId}
              setIsNewClientModalOpen={orderForm.setIsNewClientModalOpen}
              clientsList={orderForm.clientsList}
              queryClientId={orderForm.queryClientId}
            />

            <EquipmentSection
              clientId={orderForm.clientId}
              equipmentId={orderForm.equipmentId}
              setEquipmentId={orderForm.setEquipmentId}
              equipments={orderForm.equipments}
              queryEquipmentId={orderForm.queryEquipmentId}
              isManualEquipment={orderForm.isManualEquipment}
              equipmentDetails={orderForm.equipmentDetails}
              setEquipmentDetails={orderForm.setEquipmentDetails}
              onNewEquipment={() => orderForm.setIsEquipmentModalOpen(true)}
            />
          </Card>

          <ProblemSection
            status={orderForm.status}
            setStatus={orderForm.setStatus}
            scheduledAt={orderForm.scheduledAt}
            setScheduledAt={orderForm.setScheduledAt}
            scheduledAtError={orderForm.scheduledAtError}
            priority={orderForm.priority}
            setPriority={orderForm.setPriority}
            technicianId={orderForm.technicianId}
            setTechnicianId={orderForm.setTechnicianId}
            technicians={orderForm.technicians}
            deliveryPrediction={orderForm.deliveryPrediction}
            setDeliveryPrediction={orderForm.setDeliveryPrediction}
            serviceValue={orderForm.serviceValue}
            setServiceValue={orderForm.setServiceValue}
            discount={orderForm.discount}
            setDiscount={orderForm.setDiscount}
            reportedProblem={orderForm.reportedProblem}
            setReportedProblem={orderForm.setReportedProblem}
            hideQuill
          />
        </div>

        <ProblemSection
          status={orderForm.status}
          setStatus={orderForm.setStatus}
          priority={orderForm.priority}
          setPriority={orderForm.setPriority}
          technicianId={orderForm.technicianId}
          setTechnicianId={orderForm.setTechnicianId}
          technicians={orderForm.technicians}
          deliveryPrediction={orderForm.deliveryPrediction}
          setDeliveryPrediction={orderForm.setDeliveryPrediction}
          serviceValue={orderForm.serviceValue}
          setServiceValue={orderForm.setServiceValue}
          discount={orderForm.discount}
          setDiscount={orderForm.setDiscount}
          reportedProblem={orderForm.reportedProblem}
          setReportedProblem={orderForm.setReportedProblem}
          onFormatProblem={orderForm.formatProblem}
          formattingProblem={orderForm.formattingProblem}
          mediaFiles={orderForm.problemMediaFiles}
          uploadingMedia={orderForm.uploadingProblemMedia}
          onFileUpload={orderForm.handleProblemFileUpload}
          onRemoveFile={orderForm.handleRemoveProblemFile}
          quillOnly
        />

        <ItemsSection
          inventory={orderForm.inventory}
          currentProductId={orderForm.currentProductId}
          setCurrentProductId={orderForm.setCurrentProductId}
          setIsNewProductModalOpen={orderForm.setIsNewProductModalOpen}
          currentProductQty={orderForm.currentProductQty}
          setCurrentProductQty={orderForm.setCurrentProductQty}
          productAddError={orderForm.productAddError}
          setProductAddError={orderForm.setProductAddError}
          handleAddProduct={orderForm.handleAddProduct}
          selectedProducts={orderForm.selectedProducts}
          handleRemoveProduct={orderForm.handleRemoveProduct}
          handleUpdateCustomProduct={orderForm.handleUpdateCustomProduct}
          customPartName={orderForm.customPartName}
          setCustomPartName={orderForm.setCustomPartName}
          customPartQty={orderForm.customPartQty}
          setCustomPartQty={orderForm.setCustomPartQty}
          customPartPrice={orderForm.customPartPrice}
          setCustomPartPrice={orderForm.setCustomPartPrice}
          customPartCost={orderForm.customPartCost}
          setCustomPartCost={orderForm.setCustomPartCost}
          customPartLink={orderForm.customPartLink}
          setCustomPartLink={orderForm.setCustomPartLink}
          handleAddCustomProduct={orderForm.handleAddCustomProduct}
          availableServices={orderForm.availableServices}
          currentServiceId={orderForm.currentServiceId}
          handleServiceSelect={orderForm.handleServiceSelect}
          currentServiceQty={orderForm.currentServiceQty}
          setCurrentServiceQty={orderForm.setCurrentServiceQty}
          currentServicePrice={orderForm.currentServicePrice}
          setCurrentServicePrice={orderForm.setCurrentServicePrice}
          handleAddService={orderForm.handleAddService}
          selectedServices={orderForm.selectedServices}
          handleRemoveService={orderForm.handleRemoveService}
        />

        <FinancialSection
          subtotalValue={orderForm.subtotalValue}
          discount={orderForm.discount}
          totalValue={orderForm.totalValue}
          loading={orderForm.loading}
        />
      </form>

      <EquipmentModal
        open={orderForm.isEquipmentModalOpen}
        clientName={
          orderForm.clientsList.find((c) => c.id === orderForm.clientId)?.name
        }
        categories={orderForm.categories}
        saving={orderForm.savingEquipment}
        errorMsg={orderForm.equipmentModalError}
        onClose={() => orderForm.setIsEquipmentModalOpen(false)}
        onSubmit={orderForm.handleCreateEquipment}
        onCreateCategory={orderForm.handleCreateEquipmentCategory}
      />

      <ClientModal
        isNewClientModalOpen={orderForm.isNewClientModalOpen}
        setIsNewClientModalOpen={orderForm.setIsNewClientModalOpen}
        clientModalStep={orderForm.clientModalStep}
        setClientModalStep={orderForm.setClientModalStep}
        clientModalError={orderForm.clientModalError}
        setClientModalError={orderForm.setClientModalError}
        newClientType={orderForm.newClientType}
        setNewClientType={orderForm.setNewClientType}
        newClientName={orderForm.newClientName}
        setNewClientName={orderForm.setNewClientName}
        newClientDoc={orderForm.newClientDoc}
        setNewClientDoc={orderForm.setNewClientDoc}
        newClientPhone={orderForm.newClientPhone}
        setNewClientPhone={orderForm.setNewClientPhone}
        newClientEmail={orderForm.newClientEmail}
        setNewClientEmail={orderForm.setNewClientEmail}
        newEqName={orderForm.newEqName}
        setNewEqName={orderForm.setNewEqName}
        newEqBrand={orderForm.newEqBrand}
        setNewEqBrand={orderForm.setNewEqBrand}
        newEqModel={orderForm.newEqModel}
        setNewEqModel={orderForm.setNewEqModel}
        newEqSerial={orderForm.newEqSerial}
        setNewEqSerial={orderForm.setNewEqSerial}
        categories={orderForm.categories}
        newEqCategoryId={orderForm.newEqCategoryId}
        setNewEqCategoryId={orderForm.setNewEqCategoryId}
        onCreateCategory={orderForm.handleCreateEquipmentCategory}
        newEqProcessor={orderForm.newEqProcessor}
        setNewEqProcessor={orderForm.setNewEqProcessor}
        newEqRam={orderForm.newEqRam}
        setNewEqRam={orderForm.setNewEqRam}
        newEqStorage={orderForm.newEqStorage}
        setNewEqStorage={orderForm.setNewEqStorage}
        newEqGpuType={orderForm.newEqGpuType}
        setNewEqGpuType={orderForm.setNewEqGpuType}
        newEqGpuModel={orderForm.newEqGpuModel}
        setNewEqGpuModel={orderForm.setNewEqGpuModel}
        savingClient={orderForm.savingClient}
        handleSaveClient={orderForm.handleSaveClient}
        handleNextStep={orderForm.handleNextStep}
      />

      <ProductModal
        isNewProductModalOpen={orderForm.isNewProductModalOpen}
        setIsNewProductModalOpen={orderForm.setIsNewProductModalOpen}
        productModalError={orderForm.productModalError}
        newProdName={orderForm.newProdName}
        setNewProdName={orderForm.setNewProdName}
        newProdCategory={orderForm.newProdCategory}
        setNewProdCategory={orderForm.setNewProdCategory}
        newProdBrand={orderForm.newProdBrand}
        setNewProdBrand={orderForm.setNewProdBrand}
        newProdCapacity={orderForm.newProdCapacity}
        setNewProdCapacity={orderForm.setNewProdCapacity}
        newProdSsdTech={orderForm.newProdSsdTech}
        setNewProdSsdTech={orderForm.setNewProdSsdTech}
        newProdSsdGb={orderForm.newProdSsdGb}
        setNewProdSsdGb={orderForm.setNewProdSsdGb}
        newProdRamApp={orderForm.newProdRamApp}
        setNewProdRamApp={orderForm.setNewProdRamApp}
        newProdRamTech={orderForm.newProdRamTech}
        setNewProdRamTech={orderForm.setNewProdRamTech}
        newProdRamSpeed={orderForm.newProdRamSpeed}
        setNewProdRamSpeed={orderForm.setNewProdRamSpeed}
        newProdRamGb={orderForm.newProdRamGb}
        setNewProdRamGb={orderForm.setNewProdRamGb}
        newProdSalePrice={orderForm.newProdSalePrice}
        setNewProdSalePrice={orderForm.setNewProdSalePrice}
        newProdCostPrice={orderForm.newProdCostPrice}
        setNewProdCostPrice={orderForm.setNewProdCostPrice}
        newProdQty={orderForm.newProdQty}
        setNewProdQty={orderForm.setNewProdQty}
        savingProduct={orderForm.savingProduct}
        handleSaveProduct={orderForm.handleSaveProduct}
      />
    </>
  );
}
