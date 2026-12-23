import { TitleRoute, titleMetadata } from "../../../title-route";

type Props = { params: Promise<{ title: string }> };
const path = async ({ params }: Props) => `/movies/${(await params).title}`;

export const generateMetadata = async (props: Props) => titleMetadata(await path(props));
export default async function Page(props: Props) {
  return TitleRoute({ path: await path(props) });
}
