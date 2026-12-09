import { Card, Empty } from 'antd';
import { PageHeader } from '../../components/common';

/** A stage page with no fields yet: its fields are still to be defined. */
function StagePlaceholder({ title }: { title: string }) {
  return (
    <>
      <PageHeader title={title} />
      <Card>
        <Empty description="No fields have been set up for this stage yet." />
      </Card>
    </>
  );
}

export const SiteVisits = () => <StagePlaceholder title="Site visit" />;
export const DataCollections = () => <StagePlaceholder title="Data collection" />;
export const MaterialOrders = () => <StagePlaceholder title="Material order" />;
export const Installations = () => <StagePlaceholder title="Installation" />;
export const PostInstallations = () => <StagePlaceholder title="Post installation" />;
export const Warranties = () => <StagePlaceholder title="Warranty details" />;
